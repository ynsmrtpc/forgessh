use std::time::{Duration, SystemTime, UNIX_EPOCH};

use async_trait::async_trait;
use serde_json::Value;

use crate::models::{
    AaPanelInfo, DbEngine, Pm2AppItem, WebAccessMode, WebActionResult, WebCapabilities,
    WebDatabaseItem, WebDbCreateInput, WebFtpItem, WebProviderKind, WebSiteConfigResult,
    WebSiteCreateInput, WebSiteItem, WebSiteType, WebSslCertItem, WebStackOverview,
};
use crate::ssh::russh_client::open_local_tcp_tunnel;
use crate::ssh::transport::SshTransport;

use super::traits::{
    WebDatabaseManager, WebFtpManager, WebPm2Manager, WebSiteManager, WebSslManager,
    WebStackProvider,
};
use super::{
    attach_ssl_to_sites, ensure_not_system_db, fetch_pm2_logs, generate_secure_password,
    list_pm2_apps, parse_openssl_enddate_and_issuer, run_pm2_action, shell_quote,
    validate_db_identifier, validate_db_password, validate_docroot, validate_domain,
    validate_ftp_username, validate_php_version, validate_port, validate_site_name,
    WebCallContext,
};

/// RFC 1321 MD5 — yalnızca aaPanel'in zorunlu eski API imza formatı (`md5(ts + md5(api_sk))`) için.
pub(crate) fn md5_digest(input: &[u8]) -> [u8; 16] {
    const S: [u32; 64] = [
        7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 5, 9, 14, 20, 5, 9, 14, 20, 5,
        9, 14, 20, 5, 9, 14, 20, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 6, 10,
        15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21,
    ];
    const K: [u32; 64] = [
        0xd76aa478, 0xe8c7b756, 0x242070db, 0xc1bdceee, 0xf57c0faf, 0x4787c62a, 0xa8304613,
        0xfd469501, 0x698098d8, 0x8b44f7af, 0xffff5bb1, 0x895cd7be, 0x6b901122, 0xfd987193,
        0xa679438e, 0x49b40821, 0xf61e2562, 0xc040b340, 0x265e5a51, 0xe9b6c7aa, 0xd62f105d,
        0x02441453, 0xd8a1e681, 0xe7d3fbc8, 0x21e1cde6, 0xc33707d6, 0xf4d50d87, 0x455a14ed,
        0xa9e3e905, 0xfcefa3f8, 0x676f02d9, 0x8d2a4c8a, 0xfffa3942, 0x8771f681, 0x6d9d6122,
        0xfde5380c, 0xa4beea44, 0x4bdecfa9, 0xf6bb4b60, 0xbebfbc70, 0x289b7ec6, 0xeaa127fa,
        0xd4ef3085, 0x04881d05, 0xd9d4d039, 0xe6db99e5, 0x1fa27cf8, 0xc4ac5665, 0xf4292244,
        0x432aff97, 0xab9423a7, 0xfc93a039, 0x655b59c3, 0x8f0ccc92, 0xffeff47d, 0x85845dd1,
        0x6fa87e4f, 0xfe2ce6e0, 0xa3014314, 0x4e0811a1, 0xf7537e82, 0xbd3af235, 0x2ad7d2bb,
        0xeb86d391,
    ];

    let bit_len = (input.len() as u64).wrapping_mul(8);
    let mut msg = input.to_vec();
    msg.push(0x80);
    while (msg.len() % 64) != 56 {
        msg.push(0x00);
    }
    msg.extend_from_slice(&bit_len.to_le_bytes());

    let mut a0: u32 = 0x67452301;
    let mut b0: u32 = 0xefcdab89;
    let mut c0: u32 = 0x98badcfe;
    let mut d0: u32 = 0x10325476;

    for chunk in msg.chunks_exact(64) {
        let mut m = [0u32; 16];
        for (i, word) in m.iter_mut().enumerate() {
            let start = i * 4;
            *word = u32::from_le_bytes([
                chunk[start],
                chunk[start + 1],
                chunk[start + 2],
                chunk[start + 3],
            ]);
        }

        let mut a = a0;
        let mut b = b0;
        let mut c = c0;
        let mut d = d0;

        for i in 0..64 {
            let (f, g) = match i {
                0..=15 => ((b & c) | ((!b) & d), i),
                16..=31 => ((d & b) | ((!d) & c), (5 * i + 1) % 16),
                32..=47 => (b ^ c ^ d, (3 * i + 5) % 16),
                _ => (c ^ (b | (!d)), (7 * i) % 16),
            };
            let temp = d;
            d = c;
            c = b;
            let sum = a.wrapping_add(f).wrapping_add(K[i]).wrapping_add(m[g]);
            b = b.wrapping_add(sum.rotate_left(S[i]));
            a = temp;
        }

        a0 = a0.wrapping_add(a);
        b0 = b0.wrapping_add(b);
        c0 = c0.wrapping_add(c);
        d0 = d0.wrapping_add(d);
    }

    let mut digest = [0u8; 16];
    digest[0..4].copy_from_slice(&a0.to_le_bytes());
    digest[4..8].copy_from_slice(&b0.to_le_bytes());
    digest[8..12].copy_from_slice(&c0.to_le_bytes());
    digest[12..16].copy_from_slice(&d0.to_le_bytes());
    digest
}

pub(crate) fn md5_hex(input: &[u8]) -> String {
    const HEX: &[u8; 16] = b"0123456789abcdef";
    let digest = md5_digest(input);
    let mut out = String::with_capacity(32);
    for b in digest {
        out.push(HEX[(b >> 4) as usize] as char);
        out.push(HEX[(b & 0x0f) as usize] as char);
    }
    out
}

/// aaPanel API istek imzasını üretir: `(request_time, md5(request_time + md5(api_key)))`.
pub(crate) fn build_aapanel_signature(api_key: &str, timestamp: u64) -> (String, String) {
    let ts = timestamp.to_string();
    let key_hash = md5_hex(api_key.as_bytes());
    let combined = format!("{ts}{key_hash}");
    let token = md5_hex(combined.as_bytes());
    (ts, token)
}

fn encode_form_urlencoded(params: &[(String, String)]) -> String {
    fn push_encoded(buf: &mut String, s: &str) {
        for b in s.bytes() {
            match b {
                b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => {
                    buf.push(b as char);
                }
                b' ' => buf.push('+'),
                _ => {
                    const HEX: &[u8; 16] = b"0123456789ABCDEF";
                    buf.push('%');
                    buf.push(HEX[(b >> 4) as usize] as char);
                    buf.push(HEX[(b & 0x0f) as usize] as char);
                }
            }
        }
    }
    let mut out = String::new();
    for (idx, (k, v)) in params.iter().enumerate() {
        if idx > 0 {
            out.push('&');
        }
        push_encoded(&mut out, k);
        out.push('=');
        push_encoded(&mut out, v);
    }
    out
}

/// Salt-okunur aaPanel Phase A SSH keşif komutu.
/// Önemli: `default.db` yalnızca geçici kopya üzerinden salt-okunur okunur; `admin_path.pl` ve `api.json` sırları asla yazdırılmaz.
const AAPANEL_PHASE_A_CMD: &str = r#"
printf '__AAPANEL_PROBE__\n'
PANEL=/www/server/panel
if [ ! -d "$PANEL" ]; then
  printf 'DETECTED=0\n'
  exit 0
fi
printf 'DETECTED=1\n'
if [ -f "$PANEL/data/port.pl" ]; then
  printf 'PORT=%s\n' "$(head -n1 "$PANEL/data/port.pl" 2>/dev/null | tr -dc '0-9')"
fi
if [ -f "$PANEL/data/ssl.pl" ]; then
  SSL_RAW="$(head -n1 "$PANEL/data/ssl.pl" 2>/dev/null | tr -d '[:space:]')"
  if [ "$SSL_RAW" = "False" ] || [ "$SSL_RAW" = "false" ] || [ "$SSL_RAW" = "0" ] || [ -z "$SSL_RAW" ]; then
    printf 'USE_TLS=0\n'
  else
    printf 'USE_TLS=1\n'
  fi
else
  printf 'USE_TLS=0\n'
fi
if [ -f "$PANEL/data/admin_path.pl" ] && [ -s "$PANEL/data/admin_path.pl" ]; then
  printf 'HAS_ENTRANCE=1\n'
else
  printf 'HAS_ENTRANCE=0\n'
fi
if [ -f "$PANEL/class/common.py" ]; then
  VER="$(grep -E '^\s*version\s*=' "$PANEL/class/common.py" 2>/dev/null | head -n1 | sed -E "s/.*['\"]([0-9.]+)['\"].*/\1/")"
  printf 'VERSION=%s\n' "$VER"
fi
if [ -f "$PANEL/config/api.json" ]; then
  if command -v python3 >/dev/null 2>&1; then
    API_OPEN="$(python3 -c 'import json; d=json.load(open("/www/server/panel/config/api.json")); print("1" if d.get("open") else "0")' 2>/dev/null || echo 0)"
  else
    API_OPEN="$(grep -E '"open"\s*:\s*true' "$PANEL/config/api.json" >/dev/null 2>&1 && echo 1 || echo 0)"
  fi
  printf 'API_ENABLED=%s\n' "$API_OPEN"
else
  printf 'API_ENABLED=0\n'
fi
if command -v bt >/dev/null 2>&1; then
  ST="$(bt status 2>&1 | head -n 4 | tr '\n' ' ' | tr '\r' ' ')"
  printf 'PANEL_STATUS=%s\n' "$ST"
fi
if command -v nginx >/dev/null 2>&1 || [ -x /www/server/nginx/sbin/nginx ]; then
  printf 'WEBSERVER=nginx\n'
elif command -v apache2 >/dev/null 2>&1 || command -v httpd >/dev/null 2>&1; then
  printf 'WEBSERVER=apache\n'
elif [ -d /usr/local/lsws ]; then
  printf 'WEBSERVER=openlitespeed\n'
fi
if command -v mariadbd >/dev/null 2>&1 || command -v mariadb >/dev/null 2>&1; then
  printf 'DB_ENGINE=mariadb\n'
elif command -v mysqld >/dev/null 2>&1 || command -v mysql >/dev/null 2>&1; then
  printf 'DB_ENGINE=mysql\n'
elif command -v psql >/dev/null 2>&1; then
  printf 'DB_ENGINE=postgresql\n'
else
  printf 'DB_ENGINE=unknown\n'
fi
if command -v pm2 >/dev/null 2>&1; then
  printf 'PM2=1\n'
else
  printf 'PM2=0\n'
fi
if [ -f "$PANEL/data/default.db" ]; then
  TMPDB="$(mktemp /tmp/forgessh-aapanel-db.XXXXXX 2>/dev/null || true)"
  if [ -n "$TMPDB" ]; then
    trap 'rm -f "$TMPDB"' EXIT
    cp "$PANEL/data/default.db" "$TMPDB" 2>/dev/null || true
    if command -v sqlite3 >/dev/null 2>&1; then
      printf '__DB_SITES__\n'
      sqlite3 -readonly -separator '|' "$TMPDB" "SELECT id, name, path, status, IFNULL(project_type,'PHP') FROM sites;" 2>/dev/null || true
      printf '__DB_DOMAINS__\n'
      sqlite3 -readonly -separator '|' "$TMPDB" "SELECT pid, name, port FROM domain;" 2>/dev/null || true
      printf '__DB_DATABASES__\n'
      sqlite3 -readonly -separator '|' "$TMPDB" "SELECT id, name, username, accept, IFNULL(type,'MySQL') FROM databases;" 2>/dev/null || true
      printf '__DB_FTPS__\n'
      sqlite3 -readonly -separator '|' "$TMPDB" "SELECT id, name, path, status FROM ftps;" 2>/dev/null || true
    elif command -v python3 >/dev/null 2>&1; then
      python3 - "$TMPDB" <<'PY' 2>/dev/null || true
import sqlite3, sys
conn = sqlite3.connect(f"file:{sys.argv[1]}?mode=ro", uri=True)
cur = conn.cursor()
def dump(marker, sql):
    print(marker)
    try:
        for row in cur.execute(sql):
            print("|".join("" if v is None else str(v) for v in row))
    except Exception:
        pass
dump("__DB_SITES__", "SELECT id, name, path, status, IFNULL(project_type,'PHP') FROM sites")
dump("__DB_DOMAINS__", "SELECT pid, name, port FROM domain")
dump("__DB_DATABASES__", "SELECT id, name, username, accept, IFNULL(type,'MySQL') FROM databases")
dump("__DB_FTPS__", "SELECT id, name, path, status FROM ftps")
PY
    fi
    rm -f "$TMPDB"
  fi
fi
printf '__AAPANEL_CERTS__\n'
if command -v openssl >/dev/null 2>&1 && [ -d "$PANEL/vhost/cert" ]; then
  for cert in "$PANEL/vhost/cert"/*/fullchain.pem; do
    [ -f "$cert" ] || continue
    dom="$(basename "$(dirname "$cert")")"
    printf '__CERT__=%s|%s\n' "$dom" "$cert"
    openssl x509 -noout -enddate -issuer -in "$cert" 2>/dev/null || true
  done
fi
printf '__AAPANEL_END__\n'
"#;

#[derive(Debug, Default)]
struct AaPanelSnapshot {
    detected: bool,
    port: Option<u16>,
    use_tls: bool,
    version: Option<String>,
    has_entrance_path: bool,
    api_enabled: bool,
    panel_status: Option<String>,
    web_server: Option<String>,
    db_engine: DbEngine,
    pm2_installed: bool,
    sites: Vec<WebSiteItem>,
    databases: Vec<WebDatabaseItem>,
    db_ids: Vec<(String, String)>,
    ssl_certs: Vec<WebSslCertItem>,
    ftp_accounts: Vec<WebFtpItem>,
    ftp_ids: Vec<(String, String)>,
}

fn parse_aapanel_snapshot(raw: &str) -> AaPanelSnapshot {
    let mut snap = AaPanelSnapshot::default();
    let mut section = "meta";
    let mut domain_map: Vec<(String, String, Option<u16>)> = Vec::new();
    let mut current_cert: Option<(String, String, String)> = None;

    let flush_cert = |snap: &mut AaPanelSnapshot, slot: &mut Option<(String, String, String)>| {
        if let Some((dom, path, buf)) = slot.take() {
            let (expires_at, days_left, issuer) = parse_openssl_enddate_and_issuer(&buf);
            snap.ssl_certs.push(WebSslCertItem {
                domain: dom,
                issuer,
                expires_at,
                days_left,
                cert_path: path,
                source: WebProviderKind::Aapanel,
            });
        }
    };

    for line in raw.lines() {
        let trimmed = line.trim();
        if trimmed.is_empty() {
            continue;
        }
        match trimmed {
            "__AAPANEL_PROBE__" => {
                section = "meta";
                continue;
            }
            "__DB_SITES__" => {
                section = "sites";
                continue;
            }
            "__DB_DOMAINS__" => {
                section = "domains";
                continue;
            }
            "__DB_DATABASES__" => {
                section = "databases";
                continue;
            }
            "__DB_FTPS__" => {
                section = "ftps";
                continue;
            }
            "__AAPANEL_CERTS__" => {
                section = "certs";
                continue;
            }
            "__AAPANEL_END__" => {
                flush_cert(&mut snap, &mut current_cert);
                break;
            }
            _ => {}
        }

        match section {
            "meta" => {
                if let Some((k, v)) = trimmed.split_once('=') {
                    let key = k.trim();
                    let val = v.trim();
                    match key {
                        "DETECTED" => snap.detected = val == "1",
                        "PORT" => snap.port = val.parse::<u16>().ok().filter(|p| *p > 0),
                        "USE_TLS" => snap.use_tls = val == "1",
                        "VERSION" if !val.is_empty() => snap.version = Some(val.to_string()),
                        "HAS_ENTRANCE" => snap.has_entrance_path = val == "1",
                        "API_ENABLED" => snap.api_enabled = val == "1",
                        "PANEL_STATUS" if !val.is_empty() => {
                            let lower = val.to_ascii_lowercase();
                            let normalized = if lower.contains("not running")
                                || lower.contains("stopped")
                            {
                                "stopped"
                            } else if lower.contains("running") {
                                "running"
                            } else {
                                val
                            };
                            snap.panel_status = Some(normalized.to_string());
                        }
                        "WEBSERVER" if !val.is_empty() => snap.web_server = Some(val.to_string()),
                        "DB_ENGINE" => {
                            snap.db_engine = match val {
                                "mariadb" => DbEngine::Mariadb,
                                "mysql" => DbEngine::Mysql,
                                "postgresql" => DbEngine::Postgresql,
                                _ => DbEngine::Unknown,
                            };
                        }
                        "PM2" => snap.pm2_installed = val == "1",
                        _ => {}
                    }
                }
            }
            "sites" => {
                let parts: Vec<&str> = trimmed.splitn(5, '|').collect();
                if parts.len() >= 4 {
                    let id = parts[0].trim().to_string();
                    let name = parts[1].trim().to_string();
                    let path = parts[2].trim();
                    let status = parts[3].trim();
                    let ptype = parts.get(4).map(|s| s.trim().to_ascii_lowercase()).unwrap_or_default();
                    let site_type = if ptype.contains("proxy") || ptype.contains("node") {
                        WebSiteType::Proxy
                    } else if ptype.contains("html") || ptype.contains("static") {
                        WebSiteType::Static
                    } else {
                        WebSiteType::Php
                    };
                    snap.sites.push(WebSiteItem {
                        id,
                        name: name.clone(),
                        domain: Some(name),
                        port: None,
                        site_type,
                        root_path: if path.is_empty() {
                            None
                        } else {
                            Some(path.to_string())
                        },
                        proxy_target: None,
                        enabled: status == "1",
                        php_version: None,
                        ssl_enabled: false,
                        ssl_days_left: None,
                        source: WebProviderKind::Aapanel,
                    });
                }
            }
            "domains" => {
                let parts: Vec<&str> = trimmed.splitn(3, '|').collect();
                if parts.len() >= 2 {
                    let pid = parts[0].trim().to_string();
                    let dom = parts[1].trim().to_string();
                    let port = parts.get(2).and_then(|p| p.trim().parse::<u16>().ok());
                    domain_map.push((pid, dom, port));
                }
            }
            "databases" => {
                let parts: Vec<&str> = trimmed.splitn(5, '|').collect();
                if parts.len() >= 3 {
                    let id = parts[0].trim().to_string();
                    let name = parts[1].trim().to_string();
                    let username = parts[2].trim();
                    let host = parts.get(3).map(|s| s.trim()).filter(|s| !s.is_empty());
                    let dtype = parts.get(4).map(|s| s.trim().to_ascii_lowercase()).unwrap_or_default();
                    let engine = if dtype.contains("postgres") {
                        DbEngine::Postgresql
                    } else if dtype.contains("mariadb") {
                        DbEngine::Mariadb
                    } else if dtype.contains("mysql") || snap.db_engine == DbEngine::Unknown {
                        DbEngine::Mysql
                    } else {
                        snap.db_engine
                    };
                    snap.db_ids.push((name.clone(), id));
                    snap.databases.push(WebDatabaseItem {
                        name,
                        engine,
                        username: if username.is_empty() {
                            None
                        } else {
                            Some(username.to_string())
                        },
                        host: host.map(str::to_string),
                        size_bytes: None,
                        table_count: None,
                        source: WebProviderKind::Aapanel,
                    });
                }
            }
            "ftps" => {
                let parts: Vec<&str> = trimmed.splitn(4, '|').collect();
                if parts.len() >= 4 {
                    let id = parts[0].trim().to_string();
                    let name = parts[1].trim().to_string();
                    let path = parts[2].trim();
                    let status = if parts[3].trim() == "1" {
                        "active"
                    } else {
                        "stopped"
                    };
                    snap.ftp_ids.push((name.clone(), id));
                    snap.ftp_accounts.push(WebFtpItem {
                        name,
                        path: if path.is_empty() {
                            None
                        } else {
                            Some(path.to_string())
                        },
                        status: status.to_string(),
                        source: WebProviderKind::Aapanel,
                    });
                }
            }
            "certs" => {
                if let Some(rest) = trimmed.strip_prefix("__CERT__=") {
                    flush_cert(&mut snap, &mut current_cert);
                    if let Some((dom, path)) = rest.split_once('|') {
                        current_cert = Some((
                            dom.trim().to_string(),
                            path.trim().to_string(),
                            String::new(),
                        ));
                    }
                } else if let Some((_, _, ref mut buf)) = current_cert {
                    buf.push_str(trimmed);
                    buf.push('\n');
                }
            }
            _ => {}
        }
    }
    flush_cert(&mut snap, &mut current_cert);

    for site in &mut snap.sites {
        if let Some((_, dom, port)) = domain_map.iter().find(|(pid, _, _)| pid == &site.id) {
            site.domain = Some(dom.clone());
            site.port = *port;
        }
    }

    attach_ssl_to_sites(&mut snap.sites, &snap.ssl_certs);
    snap
}

fn translate_aapanel_error(msg: &str) -> String {
    let lower = msg.to_ascii_lowercase();
    if lower.contains("ip") && (lower.contains("whitelist") || lower.contains("not in") || lower.contains("denied") || lower.contains("limit"))
        || msg.contains("IP校验失败")
        || msg.contains("IP验证失败")
        || msg.contains("未在IP白名单")
    {
        return "aaPanel API IP beyaz listesi bu isteği reddetti. aaPanel Ayarlar > API bölümünden `127.0.0.1` adresini izin verilen IP listesine (`limit_addr`) ekleyin.".to_string();
    }
    if lower.contains("key") || lower.contains("token") || msg.contains("密钥") || msg.contains("API接口未开启") {
        return "aaPanel Open API doğrulaması başarısız oldu. API'nin açık olduğundan ve API anahtarının doğru kaydedildiğinden emin olun.".to_string();
    }
    format!("aaPanel API hatası: {msg}")
}

/// aaPanel sağlayıcısı: Phase A (salt-okunur SSH) + Phase B (SSH loopback tüneli üzerinden Open API).
pub struct AaPanelProvider {
    ctx: WebCallContext,
}

impl AaPanelProvider {
    pub fn new(ctx: WebCallContext) -> Self {
        Self { ctx }
    }

    async fn read_snapshot(&self, transport: &dyn SshTransport) -> Result<AaPanelSnapshot, String> {
        let out = tokio::time::timeout(
            Duration::from_secs(15),
            transport.exec(AAPANEL_PHASE_A_CMD),
        )
        .await
        .map_err(|_| "aaPanel salt-okunur keşif zaman aşımına uğradı.".to_string())?
        .map_err(|e| e.to_string())?;
        Ok(parse_aapanel_snapshot(&out.stdout))
    }

    fn effective_port_and_tls(&self, snap: &AaPanelSnapshot) -> (u16, bool) {
        let port = self.ctx.aapanel_port_override.or(snap.port).unwrap_or(7800);
        let use_tls = self.ctx.aapanel_use_tls_override.unwrap_or(snap.use_tls);
        (port, use_tls)
    }

    fn build_info(&self, snap: &AaPanelSnapshot, warning: Option<String>, tunnel_ready: bool) -> AaPanelInfo {
        let (port, use_tls) = self.effective_port_and_tls(snap);
        let api_key_configured = self
            .ctx
            .aapanel_api_key
            .as_deref()
            .map(str::trim)
            .is_some_and(|s| !s.is_empty());

        let mut warnings = Vec::new();
        if let Some(w) = warning {
            warnings.push(w);
        }
        if snap.has_entrance_path && !api_key_configured {
            warnings.push(
                "Giriş yolu (Security Entrance) aktif. Salt-okunur SSH görünümü çalışır; yazma işlemleri için API anahtarı ekleyin."
                    .to_string(),
            );
        }
        if !snap.api_enabled && !api_key_configured {
            warnings.push(
                "aaPanel Open API kapalı görünüyor. Yazma işlemleri için aaPanel Ayarlar > API bölümünden etkinleştirin ve `127.0.0.1` adresini beyaz listeye ekleyin."
                    .to_string(),
            );
        }

        AaPanelInfo {
            detected: snap.detected,
            port: Some(port),
            use_tls,
            version: snap.version.clone(),
            has_entrance_path: snap.has_entrance_path,
            api_enabled: snap.api_enabled,
            api_key_configured,
            panel_status: snap.panel_status.clone(),
            tunnel_ready,
            warning: if warnings.is_empty() {
                None
            } else {
                Some(warnings.join(" "))
            },
        }
    }

    pub async fn probe_panel_info(&self, transport: &dyn SshTransport) -> Result<AaPanelInfo, String> {
        let snap = self.read_snapshot(transport).await?;
        let api_key_configured = self
            .ctx
            .aapanel_api_key
            .as_deref()
            .map(str::trim)
            .is_some_and(|s| !s.is_empty());
        let tunnel_ready = api_key_configured && (self.ctx.is_mock || snap.port.is_some() || self.ctx.aapanel_port_override.is_some());
        Ok(self.build_info(&snap, None, tunnel_ready))
    }

    fn require_api_key(&self) -> Result<String, String> {
        self.ctx
            .aapanel_api_key
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(str::to_string)
            .ok_or_else(|| {
                "Bu işlem için aaPanel API anahtarı gereklidir. Web Yığını ekranındaki aaPanel API bağlantısı formundan anahtarınızı yerel şifreli kasaya ekleyin."
                    .to_string()
            })
    }

    async fn call_api_json(
        &self,
        snap: &AaPanelSnapshot,
        path: &str,
        extra_params: Vec<(String, String)>,
    ) -> Result<Value, String> {
        let api_key = self.require_api_key()?;
        if self.ctx.is_mock {
            return Ok(serde_json::json!({
                "status": true,
                "msg": format!("[mock aaPanel API] {path} işlemi başarılı.")
            }));
        }

        let (panel_port, use_tls) = self.effective_port_and_tls(snap);
        let tunnel = open_local_tcp_tunnel(&self.ctx.conn_config, "127.0.0.1", panel_port).await?;
        self.ctx
            .record_observed_host_key(tunnel.observed_host_key_fingerprint().map(str::to_string));

        let local_port = tunnel.local_port();
        let scheme = if use_tls { "https" } else { "http" };
        let url = format!("{scheme}://127.0.0.1:{local_port}{path}");

        // Yalnızca bu loopback tünel istemcisinde self-signed panel sertifikasına izin verilir; yönlendirme kapalıdır.
        let mut builder = reqwest::Client::builder()
            .connect_timeout(Duration::from_secs(8))
            .timeout(Duration::from_secs(15))
            .redirect(reqwest::redirect::Policy::none());
        if use_tls {
            builder = builder.danger_accept_invalid_certs(true);
        }
        let client = builder
            .build()
            .map_err(|e| format!("aaPanel tünel HTTP istemcisi başlatılamadı: {e}"))?;

        let now_ts = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_secs())
            .unwrap_or(0);
        let (request_time, request_token) = build_aapanel_signature(&api_key, now_ts);

        let mut form = vec![
            ("request_time".to_string(), request_time),
            ("request_token".to_string(), request_token),
        ];
        form.extend(extra_params);
        let body = encode_form_urlencoded(&form);

        // Tek deneme — aaPanel'in 20 hatalı istek IP ban eşiğini tetiklememek için otomatik tekrar yapılmaz.
        let response_res = client
            .post(&url)
            .header("Content-Type", "application/x-www-form-urlencoded")
            .body(body)
            .send()
            .await;

        let response = match response_res {
            Ok(resp) => resp,
            Err(err) => {
                tunnel.close().await;
                return Err(format!(
                    "SSH tüneli üzerinden aaPanel API'ye ulaşılamadı ({scheme}://127.0.0.1:{panel_port}): {err}. Port ve TLS (HTTPS) ayarını kontrol edin."
                ));
            }
        };

        let status = response.status();
        let text = response.text().await.unwrap_or_default();
        tunnel.close().await;

        if status.is_redirection() {
            return Err(format!(
                "aaPanel yönlendirme yanıtı verdi (HTTP {}). TLS (HTTPS) veya port ayarını kontrol edin.",
                status.as_u16()
            ));
        }
        if !status.is_success() {
            return Err(format!(
                "aaPanel API beklenmeyen HTTP durum kodu döndürdü: {}.",
                status.as_u16()
            ));
        }

        let value: Value = serde_json::from_str(&text)
            .map_err(|_| translate_aapanel_error(text.chars().take(240).collect::<String>().trim()))?;
        Ok(value)
    }

    fn parse_api_action_result(val: &Value, default_ok_msg: &str) -> WebActionResult {
        let ok = match val.get("status") {
            Some(Value::Bool(b)) => *b,
            Some(Value::Number(n)) => n.as_i64() == Some(1),
            _ => val.get("siteStatus").is_some() || val.get("id").is_some(),
        };
        let raw_msg = val
            .get("msg")
            .and_then(Value::as_str)
            .map(str::trim)
            .filter(|s| !s.is_empty());
        let message = if ok {
            raw_msg.unwrap_or(default_ok_msg).to_string()
        } else {
            translate_aapanel_error(raw_msg.unwrap_or("İşlem reddedildi"))
        };
        WebActionResult {
            ok,
            message,
            output: None,
            backup_path: None,
            generated_password: None,
        }
    }
}

#[async_trait]
impl WebSiteManager for AaPanelProvider {
    async fn list_sites(&self, transport: &dyn SshTransport) -> Result<Vec<WebSiteItem>, String> {
        Ok(self.read_snapshot(transport).await?.sites)
    }

    async fn create_site(
        &self,
        transport: &dyn SshTransport,
        input: &WebSiteCreateInput,
    ) -> Result<WebActionResult, String> {
        if input.site_type == WebSiteType::Proxy {
            return Err(
                "aaPanel üzerinden ters vekil (Proxy) sitesi oluşturma şu an desteklenmiyor; PHP veya Statik site oluşturabilir ya da ters vekil kuralını doğrudan aaPanel arayüzünden tanımlayabilirsiniz."
                    .to_string(),
            );
        }
        validate_site_name(&input.name)?;
        let domain = input.domain.as_deref().unwrap_or(&input.name);
        validate_domain(domain)?;
        let port = input.port.unwrap_or(80);
        validate_port(port, false)?;
        let docroot = match input.root_path.as_deref() {
            Some(p) if !p.trim().is_empty() => validate_docroot(p)?,
            _ => format!("/www/wwwroot/{}", input.name),
        };
        let php_ver = match input.php_version.as_deref() {
            Some(v) if !v.trim().is_empty() => {
                validate_php_version(v)?;
                v.replace('.', "")
            }
            _ => match input.site_type {
                WebSiteType::Static => "00".to_string(),
                _ => "82".to_string(),
            },
        };
        let webname_json = serde_json::json!({
            "domain": domain,
            "domainlist": [],
            "count": 0
        })
        .to_string();

        let snap = self.read_snapshot(transport).await?;
        let resp = self
            .call_api_json(
                &snap,
                "/site?action=AddSite",
                vec![
                    ("webname".to_string(), webname_json),
                    ("path".to_string(), docroot),
                    ("type_id".to_string(), "0".to_string()),
                    ("type".to_string(), "PHP".to_string()),
                    ("version".to_string(), php_ver),
                    ("port".to_string(), port.to_string()),
                    ("ps".to_string(), input.name.clone()),
                    ("ftp".to_string(), "false".to_string()),
                    ("sql".to_string(), "false".to_string()),
                ],
            )
            .await?;
        Ok(Self::parse_api_action_result(&resp, "aaPanel sitesi oluşturuldu."))
    }

    async fn toggle_site(
        &self,
        transport: &dyn SshTransport,
        id: &str,
        enabled: bool,
    ) -> Result<WebActionResult, String> {
        let snap = self.read_snapshot(transport).await?;
        let site = snap
            .sites
            .iter()
            .find(|s| s.id == id || s.name == id)
            .ok_or_else(|| format!("aaPanel sitesi bulunamadı: '{id}'"))?;
        let path = if enabled {
            "/site?action=SiteStart"
        } else {
            "/site?action=SiteStop"
        };
        let resp = self
            .call_api_json(
                &snap,
                path,
                vec![
                    ("id".to_string(), site.id.clone()),
                    ("name".to_string(), site.name.clone()),
                ],
            )
            .await?;
        let msg = if enabled {
            "Site etkinleştirildi."
        } else {
            "Site durduruldu."
        };
        Ok(Self::parse_api_action_result(&resp, msg))
    }

    async fn delete_site(
        &self,
        transport: &dyn SshTransport,
        id: &str,
        delete_files: bool,
    ) -> Result<WebActionResult, String> {
        let snap = self.read_snapshot(transport).await?;
        let site = snap
            .sites
            .iter()
            .find(|s| s.id == id || s.name == id)
            .ok_or_else(|| format!("aaPanel sitesi bulunamadı: '{id}'"))?;
        if delete_files {
            if let Some(ref root) = site.root_path {
                validate_docroot(root)?;
            }
        }
        let mut params = vec![
            ("id".to_string(), site.id.clone()),
            ("webname".to_string(), site.name.clone()),
        ];
        if delete_files {
            params.push(("path".to_string(), "1".to_string()));
        }
        let resp = self
            .call_api_json(&snap, "/site?action=DeleteSite", params)
            .await?;
        Ok(Self::parse_api_action_result(&resp, "aaPanel sitesi silindi."))
    }

    async fn get_site_config(
        &self,
        transport: &dyn SshTransport,
        id: &str,
    ) -> Result<WebSiteConfigResult, String> {
        // aaPanel Dosya Yöneticisi API'si CVE riskleri nedeniyle ASLA kullanılmaz; vhost salt-okunur SSH ile okunur.
        let snap = self.read_snapshot(transport).await?;
        let site_name = snap
            .sites
            .iter()
            .find(|s| s.id == id || s.name == id)
            .map(|s| s.name.as_str())
            .unwrap_or(id);
        validate_site_name(site_name)?;
        let qname = shell_quote(site_name);
        let cmd = format!(
            "for p in \
\"/www/server/panel/vhost/nginx\"/{qname}.conf \
\"/www/server/panel/vhost/apache\"/{qname}.conf \
\"/www/server/panel/vhost/openlitespeed\"/{qname}.conf; do \
  if [ -f \"$p\" ]; then printf '__CFG_PATH__=%s\\n' \"$p\"; cat \"$p\"; exit 0; fi; \
done; echo '__CFG_MISSING__'"
        );
        let out = tokio::time::timeout(Duration::from_secs(10), transport.exec(&cmd))
            .await
            .map_err(|_| "aaPanel vhost yapılandırması okunurken zaman aşımı.".to_string())?
            .map_err(|e| e.to_string())?;
        if out.stdout.contains("__CFG_MISSING__") {
            return Ok(WebSiteConfigResult {
                ok: false,
                path: format!("/www/server/panel/vhost/nginx/{site_name}.conf"),
                content: "Site yapılandırma dosyası bulunamadı.".to_string(),
            });
        }
        let mut path = format!("/www/server/panel/vhost/nginx/{site_name}.conf");
        let mut body = Vec::new();
        for line in out.stdout.lines() {
            if let Some(p) = line.strip_prefix("__CFG_PATH__=") {
                path = p.trim().to_string();
                continue;
            }
            body.push(line);
        }
        Ok(WebSiteConfigResult {
            ok: true,
            path,
            content: body.join("\n"),
        })
    }
}

#[async_trait]
impl WebDatabaseManager for AaPanelProvider {
    async fn list_databases(
        &self,
        transport: &dyn SshTransport,
    ) -> Result<Vec<WebDatabaseItem>, String> {
        Ok(self.read_snapshot(transport).await?.databases)
    }

    async fn create_database(
        &self,
        transport: &dyn SshTransport,
        input: &WebDbCreateInput,
    ) -> Result<WebActionResult, String> {
        validate_db_identifier(&input.name)?;
        let username = input
            .username
            .as_deref()
            .filter(|s| !s.trim().is_empty())
            .unwrap_or(&input.name);
        validate_db_identifier(username)?;
        let (password, generated) = match input.password.as_deref().filter(|s| !s.is_empty()) {
            Some(pw) => {
                validate_db_password(pw)?;
                (pw.to_string(), None)
            }
            None => {
                let gen = generate_secure_password(20);
                (gen.clone(), Some(gen))
            }
        };

        let snap = self.read_snapshot(transport).await?;
        let resp = self
            .call_api_json(
                &snap,
                "/database?action=AddDatabase",
                vec![
                    ("name".to_string(), input.name.clone()),
                    ("codeing".to_string(), "utf8mb4".to_string()),
                    ("db_user".to_string(), username.to_string()),
                    ("password".to_string(), password),
                    ("dataAccess".to_string(), "127.0.0.1".to_string()),
                    ("address".to_string(), "127.0.0.1".to_string()),
                    ("ps".to_string(), input.name.clone()),
                    ("dtype".to_string(), "MySQL".to_string()),
                ],
            )
            .await?;
        let mut result = Self::parse_api_action_result(&resp, "aaPanel veritabanı oluşturuldu.");
        if result.ok {
            result.generated_password = generated;
        }
        Ok(result)
    }

    async fn delete_database(
        &self,
        transport: &dyn SshTransport,
        name: &str,
        _username: Option<&str>,
    ) -> Result<WebActionResult, String> {
        validate_db_identifier(name)?;
        ensure_not_system_db(name)?;
        let snap = self.read_snapshot(transport).await?;
        let db_id = snap
            .db_ids
            .iter()
            .find(|(db_name, _)| db_name == name)
            .map(|(_, id)| id.clone())
            .ok_or_else(|| format!("aaPanel veritabanı kaydı bulunamadı: '{name}'"))?;
        let resp = self
            .call_api_json(
                &snap,
                "/database?action=DeleteDatabase",
                vec![("id".to_string(), db_id), ("name".to_string(), name.to_string())],
            )
            .await?;
        Ok(Self::parse_api_action_result(&resp, "aaPanel veritabanı silindi."))
    }

    async fn backup_database(
        &self,
        transport: &dyn SshTransport,
        name: &str,
    ) -> Result<WebActionResult, String> {
        validate_db_identifier(name)?;
        let snap = self.read_snapshot(transport).await?;
        let db_id = snap
            .db_ids
            .iter()
            .find(|(db_name, _)| db_name == name)
            .map(|(_, id)| id.clone())
            .ok_or_else(|| format!("aaPanel veritabanı kaydı bulunamadı: '{name}'"))?;
        let resp = self
            .call_api_json(&snap, "/database?action=ToBackup", vec![("id".to_string(), db_id)])
            .await?;
        let mut result = Self::parse_api_action_result(&resp, "aaPanel veritabanı yedeği alındı.");
        if result.ok {
            result.backup_path = Some("/www/backup/database".to_string());
        }
        Ok(result)
    }
}

#[async_trait]
impl WebSslManager for AaPanelProvider {
    async fn list_certs(&self, transport: &dyn SshTransport) -> Result<Vec<WebSslCertItem>, String> {
        Ok(self.read_snapshot(transport).await?.ssl_certs)
    }

    async fn renew_cert(
        &self,
        transport: &dyn SshTransport,
        domain: &str,
    ) -> Result<WebActionResult, String> {
        validate_domain(domain)?;
        let snap = self.read_snapshot(transport).await?;
        let resp = self
            .call_api_json(
                &snap,
                "/acme?action=renew_cert",
                vec![("index".to_string(), domain.to_string())],
            )
            .await?;
        Ok(Self::parse_api_action_result(
            &resp,
            "aaPanel SSL yenileme isteği gönderildi.",
        ))
    }
}

#[async_trait]
impl WebFtpManager for AaPanelProvider {
    async fn list_ftp_accounts(
        &self,
        transport: &dyn SshTransport,
    ) -> Result<Vec<WebFtpItem>, String> {
        Ok(self.read_snapshot(transport).await?.ftp_accounts)
    }

    async fn create_ftp_account(
        &self,
        transport: &dyn SshTransport,
        username: &str,
        password: Option<&str>,
        path: Option<&str>,
    ) -> Result<WebActionResult, String> {
        validate_ftp_username(username)?;
        let ftp_path = match path.filter(|s| !s.trim().is_empty()) {
            Some(p) => validate_docroot(p)?,
            None => format!("/www/wwwroot/{username}"),
        };
        let (pw, generated) = match password.filter(|s| !s.is_empty()) {
            Some(p) => {
                validate_db_password(p)?;
                (p.to_string(), None)
            }
            None => {
                let gen = generate_secure_password(18);
                (gen.clone(), Some(gen))
            }
        };
        let snap = self.read_snapshot(transport).await?;
        let resp = self
            .call_api_json(
                &snap,
                "/ftp?action=AddUser",
                vec![
                    ("ftp_username".to_string(), username.to_string()),
                    ("ftp_password".to_string(), pw),
                    ("path".to_string(), ftp_path),
                    ("ps".to_string(), username.to_string()),
                ],
            )
            .await?;
        let mut result = Self::parse_api_action_result(&resp, "aaPanel FTP hesabı oluşturuldu.");
        if result.ok {
            result.generated_password = generated;
        }
        Ok(result)
    }

    async fn delete_ftp_account(
        &self,
        transport: &dyn SshTransport,
        name: &str,
    ) -> Result<WebActionResult, String> {
        validate_ftp_username(name)?;
        let snap = self.read_snapshot(transport).await?;
        let ftp_id = snap
            .ftp_ids
            .iter()
            .find(|(ftp_name, _)| ftp_name == name)
            .map(|(_, id)| id.clone())
            .ok_or_else(|| format!("aaPanel FTP hesabı bulunamadı: '{name}'"))?;
        let resp = self
            .call_api_json(
                &snap,
                "/ftp?action=DeleteUser",
                vec![("id".to_string(), ftp_id), ("username".to_string(), name.to_string())],
            )
            .await?;
        Ok(Self::parse_api_action_result(&resp, "aaPanel FTP hesabı silindi."))
    }
}

#[async_trait]
impl WebPm2Manager for AaPanelProvider {
    async fn list_pm2_apps(&self, transport: &dyn SshTransport) -> Result<Vec<Pm2AppItem>, String> {
        list_pm2_apps(transport).await
    }

    async fn pm2_action(
        &self,
        transport: &dyn SshTransport,
        name: &str,
        action: &str,
    ) -> Result<WebActionResult, String> {
        run_pm2_action(transport, name, action).await
    }

    async fn pm2_logs(
        &self,
        transport: &dyn SshTransport,
        name: &str,
        lines: Option<u32>,
    ) -> Result<WebSiteConfigResult, String> {
        fetch_pm2_logs(transport, name, lines, false).await
    }
}

#[async_trait]
impl WebStackProvider for AaPanelProvider {
    fn provider_kind(&self) -> WebProviderKind {
        WebProviderKind::Aapanel
    }

    fn provider_label(&self) -> &'static str {
        "aaPanel"
    }

    fn capabilities(&self) -> WebCapabilities {
        let api_ready = self
            .ctx
            .aapanel_api_key
            .as_deref()
            .map(str::trim)
            .is_some_and(|s| !s.is_empty());
        WebCapabilities {
            can_create_site: api_ready,
            can_toggle_site: api_ready,
            can_delete_site: api_ready,
            can_read_site_config: true,
            can_create_db: api_ready,
            can_delete_db: api_ready,
            can_backup_db: api_ready,
            can_renew_ssl: api_ready,
            can_manage_ftp: api_ready,
            can_manage_pm2: false,
        }
    }

    async fn inspect_overview(
        &self,
        transport: &dyn SshTransport,
    ) -> Result<WebStackOverview, String> {
        let snap = self.read_snapshot(transport).await?;
        let api_ready = self
            .ctx
            .aapanel_api_key
            .as_deref()
            .map(str::trim)
            .is_some_and(|s| !s.is_empty());
        let pm2_apps = if snap.pm2_installed {
            list_pm2_apps(transport).await.unwrap_or_default()
        } else {
            Vec::new()
        };

        let mut notes = Vec::new();
        let access_mode = if api_ready {
            notes.push(
                "aaPanel yazma işlemleri doğrudan açık port yerine SSH `direct-tcpip` tüneli (`127.0.0.1`) üzerinden imzalı API ile çalışır."
                    .to_string(),
            );
            WebAccessMode::AapanelApi
        } else {
            notes.push(
                "Salt-okunur SSH modu aktif. Site, veritabanı, SSL ve FTP değişiklikleri için aaPanel API anahtarını yerel kasaya ekleyin."
                    .to_string(),
            );
            WebAccessMode::SshReadonly
        };
        notes.push(
            "Güvenlik gereği aaPanel Dosya Yöneticisi API'si devre dışıdır; dosya düzenleme için ForgeSSH Dosya Yöneticisi ekranını kullanın."
                .to_string(),
        );

        let info = self.build_info(&snap, None, api_ready);
        let mut caps = self.capabilities();
        caps.can_manage_pm2 = snap.pm2_installed;

        Ok(WebStackOverview {
            provider: WebProviderKind::Aapanel,
            access_mode,
            provider_label: "aaPanel".to_string(),
            aapanel: Some(info),
            web_server: snap.web_server,
            db_engine: snap.db_engine,
            pm2_installed: snap.pm2_installed,
            sites: snap.sites,
            databases: snap.databases,
            ssl_certs: snap.ssl_certs,
            ftp_accounts: snap.ftp_accounts,
            pm2_apps,
            capabilities: caps,
            notes,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn md5_matches_official_rfc1321_test_vectors() {
        let vectors = [
            ("", "d41d8cd98f00b204e9800998ecf8427e"),
            ("a", "0cc175b9c0f1b6a831c399e269772661"),
            ("abc", "900150983cd24fb0d6963f7d28e17f72"),
            ("message digest", "f96b697d7cb7938d525a2f31aaf161d0"),
            (
                "abcdefghijklmnopqrstuvwxyz",
                "c3fcd3d76192e4007dfb496cca67e13b",
            ),
            (
                "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789",
                "d174ab98d277d9f5a5611c2c9f419d9f",
            ),
            (
                "12345678901234567890123456789012345678901234567890123456789012345678901234567890",
                "57edf4a22be3c955ac49da2e2107b67a",
            ),
        ];
        for (input, expected) in vectors {
            assert_eq!(md5_hex(input.as_bytes()), expected, "vektör başarısız: {input}");
        }
    }

    #[test]
    fn aapanel_signature_matches_md5_ts_plus_md5_key() {
        let (ts, token) = build_aapanel_signature("test-api-key", 1700000000);
        assert_eq!(ts, "1700000000");
        let expected_inner = md5_hex(b"test-api-key");
        let expected_outer = md5_hex(format!("1700000000{expected_inner}").as_bytes());
        assert_eq!(token, expected_outer);
        assert_eq!(token.len(), 32);
    }

    #[test]
    fn parse_aapanel_snapshot_extracts_sites_domains_dbs_ftps_and_ssl() {
        let raw = concat!(
            "__AAPANEL_PROBE__\n",
            "DETECTED=1\n",
            "PORT=7800\n",
            "USE_TLS=1\n",
            "VERSION=7.0.12\n",
            "HAS_ENTRANCE=1\n",
            "API_ENABLED=1\n",
            "PANEL_STATUS=Bt-Panel (pid 1201) already running\n",
            "WEBSERVER=nginx\n",
            "DB_ENGINE=mariadb\n",
            "PM2=1\n",
            "__DB_SITES__\n",
            "1|panel.ornek.com|/www/wwwroot/panel.ornek.com|1|PHP\n",
            "__DB_DOMAINS__\n",
            "1|panel.ornek.com|80\n",
            "__DB_DATABASES__\n",
            "10|app_db|app_user|127.0.0.1|MySQL\n",
            "__DB_FTPS__\n",
            "3|deploy_ftp|/www/wwwroot/panel.ornek.com|1\n",
            "__AAPANEL_CERTS__\n",
            "__CERT__=panel.ornek.com|/www/server/panel/vhost/cert/panel.ornek.com/fullchain.pem\n",
            "notAfter=Mar 15 12:00:00 2027 GMT\n",
            "issuer=C = US, O = Let's Encrypt, CN = R11\n",
            "__AAPANEL_END__\n",
        );
        let snap = parse_aapanel_snapshot(raw);
        assert!(snap.detected);
        assert_eq!(snap.port, Some(7800));
        assert!(snap.use_tls);
        assert_eq!(snap.version.as_deref(), Some("7.0.12"));
        assert!(snap.has_entrance_path);
        assert!(snap.api_enabled);
        assert_eq!(snap.panel_status.as_deref(), Some("running"));
        assert_eq!(snap.sites.len(), 1);
        assert_eq!(snap.sites[0].domain.as_deref(), Some("panel.ornek.com"));
        assert_eq!(snap.sites[0].port, Some(80));
        assert!(snap.sites[0].ssl_enabled);
        assert_eq!(snap.databases.len(), 1);
        assert_eq!(snap.databases[0].name, "app_db");
        assert_eq!(snap.ftp_accounts.len(), 1);
        assert_eq!(snap.ftp_accounts[0].name, "deploy_ftp");
        assert_eq!(snap.ssl_certs.len(), 1);
    }

    #[tokio::test]
    async fn create_site_rejects_proxy_instead_of_creating_php_site() {
        use crate::models::ServerType;
        use crate::ssh::mock::MockSshTransport;
        use crate::ssh::transport::SshConnectionConfig;
        use std::sync::{Arc, Mutex};

        let conn_config = SshConnectionConfig {
            host: "aapanel.ornek.com".to_string(),
            port: 22,
            username: "root".to_string(),
            server_type: ServerType::Linux,
            private_key_path: None,
            password: None,
            expected_host_key_fingerprint: None,
            sudo_password: None,
        };
        let ctx = WebCallContext {
            server_id: "srv-aapanel".to_string(),
            conn_config: conn_config.clone(),
            is_mock: true,
            is_termux: false,
            aapanel_api_key: Some("mock-key".to_string()),
            aapanel_port_override: Some(7800),
            aapanel_use_tls_override: Some(true),
            observed_host_key: Arc::new(Mutex::new(None)),
        };
        let mut transport = MockSshTransport::new();
        transport.connect(&conn_config).await.unwrap();

        let provider = AaPanelProvider::new(ctx);
        let err = provider
            .create_site(
                &transport,
                &WebSiteCreateInput {
                    server_id: "srv-aapanel".to_string(),
                    name: "api.ornek.com".to_string(),
                    domain: Some("api.ornek.com".to_string()),
                    port: Some(80),
                    site_type: WebSiteType::Proxy,
                    root_path: None,
                    proxy_target: Some("http://127.0.0.1:3000".to_string()),
                    php_version: None,
                },
            )
            .await
            .expect_err("aaPanel Proxy site oluşturma sessizce PHP'ye düşmemeli");
        assert!(err.contains("Proxy"));
    }
}
