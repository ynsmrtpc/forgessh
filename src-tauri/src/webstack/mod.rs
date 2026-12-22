pub mod aapanel;
pub mod native_linux;
pub mod termux_web;
pub mod traits;

use std::sync::{Arc, Mutex};
use std::time::Duration;

use chrono::{NaiveDate, NaiveDateTime, NaiveTime, Utc};
use rand::rngs::OsRng;
use rand::RngCore;
use serde_json::Value;

use crate::models::{
    AaPanelInfo, DbEngine, Pm2AppItem, WebAccessMode, WebActionResult, WebCapabilities,
    WebDbCreateInput, WebProviderKind, WebSiteConfigResult, WebSiteCreateInput, WebSiteItem,
    WebSslCertItem, WebStackOverview,
};
use crate::ssh::transport::{SshConnectionConfig, SshTransport};

use self::aapanel::AaPanelProvider;
use self::native_linux::NativeLinuxProvider;
use self::termux_web::TermuxWebProvider;
use self::traits::WebStackProvider;

pub const TERMUX_RESERVED_PORTS: &[u16] = &[8022, 8080, 8090, 7681];

const PROTECTED_DOCROOTS: &[&str] = &[
    "/",
    "/bin",
    "/boot",
    "/dev",
    "/etc",
    "/home",
    "/lib",
    "/lib64",
    "/opt",
    "/proc",
    "/root",
    "/run",
    "/sbin",
    "/srv",
    "/sys",
    "/tmp",
    "/usr",
    "/var",
    "/var/www",
    "/www",
    "/www/server",
    "/www/server/panel",
    "/www/wwwroot",
    "/data",
    "/data/data",
    "/data/data/com.termux",
    "/data/data/com.termux/files",
    "/data/data/com.termux/files/home",
    "/data/data/com.termux/files/home/www",
    "/data/data/com.termux/files/home/sites",
    "/data/data/com.termux/files/home/panel",
    "/data/data/com.termux/files/usr",
];

const SYSTEM_DATABASES: &[&str] = &[
    "information_schema",
    "performance_schema",
    "mysql",
    "sys",
    "postgres",
    "template0",
    "template1",
];

/// Bir webstack çağrısı için paylaşılan bağlantı, kimlik ve TOFU gözlem bağlamı.
#[derive(Clone)]
pub struct WebCallContext {
    pub server_id: String,
    pub conn_config: SshConnectionConfig,
    pub is_mock: bool,
    pub is_termux: bool,
    pub aapanel_api_key: Option<String>,
    pub aapanel_port_override: Option<u16>,
    pub aapanel_use_tls_override: Option<bool>,
    pub observed_host_key: Arc<Mutex<Option<String>>>,
}

impl WebCallContext {
    pub fn record_observed_host_key(&self, fp: Option<String>) {
        if let Some(value) = fp.filter(|v| !v.trim().is_empty()) {
            let mut guard = self
                .observed_host_key
                .lock()
                .unwrap_or_else(|e| e.into_inner());
            if guard.is_none() {
                *guard = Some(value);
            }
        }
    }

    pub fn take_observed_host_key(&self) -> Option<String> {
        self.observed_host_key
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .take()
    }
}

/// POSIX kabuk argümanlarını tek tırnak içinde güvenli biçimde kaçışlar.
pub fn shell_quote(value: &str) -> String {
    format!("'{}'", value.replace('\'', "'\\''"))
}

/// Büyük veritabanlarının dökümü uzun sürebilir.
pub(crate) const DB_BACKUP_TIMEOUT: Duration = Duration::from_secs(30 * 60);

/// Dökümü `$DEST` dosyasına sıkıştırır. POSIX sh'ta `pipefail` olmadığından döküm hatası ayrı bir
/// işaret dosyasıyla yakalanır; hatada yarım kalan yedek silinir ve komut başarısız olur.
pub(crate) fn gzip_backup_pipeline(dump_cmd: &str) -> String {
    format!(
        "umask 077; {{ {dump_cmd} || touch \"$DEST.failed\"; }} | gzip > \"$DEST\" && [ ! -e \"$DEST.failed\" ] && printf '__BACKUP_PATH__=%s\\n' \"$DEST\" || {{ rm -f \"$DEST\" \"$DEST.failed\"; exit 1; }}"
    )
}

pub fn combine_output(stdout: &str, stderr: &str) -> String {
    let out = stdout.trim();
    let err = stderr.trim();
    match (out.is_empty(), err.is_empty()) {
        (true, true) => String::new(),
        (false, true) => out.to_string(),
        (true, false) => err.to_string(),
        (false, false) => format!("{out}\n{err}"),
    }
}

/// Site adını katı biçimde doğrular (`^[A-Za-z0-9._-]{1,64}$`).
pub fn validate_site_name(name: &str) -> Result<(), String> {
    if name.is_empty() || name.len() > 64 {
        return Err(format!("Geçersiz site adı uzunluğu: '{name}'"));
    }
    if name.starts_with('-') || name.starts_with('.') || name.contains("..") {
        return Err(format!("Geçersiz site adı: '{name}'"));
    }
    if !name
        .bytes()
        .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'.' | b'_' | b'-'))
    {
        return Err(format!(
            "Geçersiz site adı: '{name}' (yalnızca A-Z, a-z, 0-9, '.', '_', '-')"
        ));
    }
    Ok(())
}

/// Alan adını RFC uyumlu biçimde doğrular.
pub fn validate_domain(domain: &str) -> Result<(), String> {
    let d = domain.trim();
    if d.is_empty() || d.len() > 253 {
        return Err(format!("Geçersiz alan adı uzunluğu: '{d}'"));
    }
    if d.starts_with('.') || d.ends_with('.') || d.contains("..") {
        return Err(format!("Geçersiz alan adı: '{d}'"));
    }
    for label in d.split('.') {
        if label.is_empty() || label.len() > 63 {
            return Err(format!("Geçersiz alan adı etiketi: '{label}'"));
        }
        if label.starts_with('-') || label.ends_with('-') {
            return Err(format!("Alan adı etiketi '-' ile başlayıp bitemez: '{label}'"));
        }
        if !label
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'-')
        {
            return Err(format!("Geçersiz karakter içeren alan adı: '{d}'"));
        }
    }
    Ok(())
}

/// Veritabanı ve kullanıcı tanımlayıcısını doğrular (`^[A-Za-z_][A-Za-z0-9_]{0,62}$`).
pub fn validate_db_identifier(name: &str) -> Result<(), String> {
    let mut bytes = name.bytes();
    let Some(first) = bytes.next() else {
        return Err("Veritabanı/kullanıcı adı boş olamaz.".to_string());
    };
    if name.len() > 63 {
        return Err(format!("Veritabanı/kullanıcı adı çok uzun: '{name}'"));
    }
    if !(first.is_ascii_alphabetic() || first == b'_') {
        return Err(format!(
            "Geçersiz veritabanı/kullanıcı adı: '{name}' (harf veya '_' ile başlamalı)"
        ));
    }
    if !bytes.all(|b| b.is_ascii_alphanumeric() || b == b'_') {
        return Err(format!(
            "Geçersiz veritabanı/kullanıcı adı: '{name}' (yalnızca A-Z, a-z, 0-9, '_')"
        ));
    }
    Ok(())
}

pub fn ensure_not_system_db(name: &str) -> Result<(), String> {
    let lower = name.to_ascii_lowercase();
    if SYSTEM_DATABASES.contains(&lower.as_str()) {
        return Err(format!("Sistem veritabanı silinemez: '{name}'"));
    }
    Ok(())
}

/// FTP kullanıcı adını doğrular (`^[A-Za-z0-9._-]{2,32}$`).
pub fn validate_ftp_username(name: &str) -> Result<(), String> {
    if name.len() < 2 || name.len() > 32 {
        return Err(format!("Geçersiz FTP kullanıcı adı uzunluğu: '{name}'"));
    }
    if name.starts_with('-') || name.starts_with('.') || name.contains("..") {
        return Err(format!("Geçersiz FTP kullanıcı adı: '{name}'"));
    }
    if !name
        .bytes()
        .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'.' | b'_' | b'-'))
    {
        return Err(format!(
            "Geçersiz FTP kullanıcı adı: '{name}' (yalnızca A-Z, a-z, 0-9, '.', '_', '-')"
        ));
    }
    Ok(())
}

/// PM2 uygulama adını doğrular (`^[A-Za-z0-9._-]{1,64}$`).
pub fn validate_pm2_name(name: &str) -> Result<(), String> {
    validate_site_name(name).map_err(|_| format!("Geçersiz PM2 uygulama adı: '{name}'"))
}

pub fn validate_pm2_action(action: &str) -> Result<(), String> {
    match action {
        "start" | "stop" | "restart" | "delete" => Ok(()),
        _ => Err(format!(
            "Geçersiz PM2 aksiyonu: '{action}' (izin verilenler: start, stop, restart, delete)"
        )),
    }
}

/// Port aralığını doğrular; Termux modunda ayrılmış portları engeller.
pub fn validate_port(port: u16, termux: bool) -> Result<(), String> {
    if termux {
        if port < 1024 {
            return Err(format!(
                "Termux ortamında 1024 altındaki ayrıcalıklı portlar kullanılamaz: {port}"
            ));
        }
        if TERMUX_RESERVED_PORTS.contains(&port) {
            return Err(format!(
                "Port {port} Termux sistem servisleri için ayrılmıştır (ayrılmış portlar: 8022, 8080, 8090, 7681)."
            ));
        }
    } else if port == 0 {
        return Err("Port numarası 1 ile 65535 arasında olmalıdır.".to_string());
    }
    Ok(())
}

/// Ters vekil (reverse proxy) hedef adresini doğrular.
pub fn validate_proxy_target(target: &str) -> Result<(), String> {
    let trimmed = target.trim();
    if !(trimmed.starts_with("http://") || trimmed.starts_with("https://")) {
        return Err("Proxy hedefi 'http://' veya 'https://' ile başlamalıdır.".to_string());
    }
    if trimmed.len() > 256 {
        return Err("Proxy hedef adresi çok uzun.".to_string());
    }
    if trimmed.bytes().any(|b| {
        b.is_ascii_control()
            || b.is_ascii_whitespace()
            || matches!(
                b,
                b';' | b'\'' | b'"' | b'`' | b'$' | b'|' | b'&' | b'<' | b'>' | b'\\' | b'{' | b'}'
            )
    }) {
        return Err(format!("Proxy hedefi geçersiz karakter içeriyor: '{trimmed}'"));
    }
    let after_scheme = trimmed
        .strip_prefix("https://")
        .or_else(|| trimmed.strip_prefix("http://"))
        .unwrap_or("");
    let host_port = after_scheme.split('/').next().unwrap_or("");
    if host_port.is_empty() {
        return Err("Proxy hedefinde sunucu adresi eksik.".to_string());
    }
    Ok(())
}

/// PHP sürüm bilgisini doğrular (ör. `8.2`, `83`, `7.4`).
pub fn validate_php_version(ver: &str) -> Result<(), String> {
    let trimmed = ver.trim();
    if trimmed.is_empty() || trimmed.len() > 8 {
        return Err(format!("Geçersiz PHP sürümü: '{trimmed}'"));
    }
    if !trimmed.bytes().all(|b| b.is_ascii_digit() || b == b'.') {
        return Err(format!("Geçersiz PHP sürümü: '{trimmed}'"));
    }
    Ok(())
}

pub fn normalize_posix_path(path: &str) -> String {
    let mut stack: Vec<&str> = Vec::new();
    for seg in path.split('/') {
        match seg {
            "" | "." => {}
            ".." => {
                stack.pop();
            }
            s => stack.push(s),
        }
    }
    if stack.is_empty() {
        "/".to_string()
    } else {
        format!("/{}", stack.join("/"))
    }
}

pub fn is_protected_docroot(path: &str) -> bool {
    let norm = normalize_posix_path(path);
    PROTECTED_DOCROOTS.contains(&norm.as_str())
}

/// Kök dizin (docroot) yolunu doğrular ve tehlikeli karakter/traversal girişimlerini reddeder.
pub fn validate_docroot(path: &str) -> Result<String, String> {
    let trimmed = path.trim();
    if trimmed.is_empty() || !trimmed.starts_with('/') {
        return Err(format!("Site kök dizini '/' ile başlamalıdır: '{trimmed}'"));
    }
    if trimmed.bytes().any(|b| {
        b.is_ascii_control()
            || matches!(
                b,
                b';' | b'\'' | b'"' | b'`' | b'$' | b'|' | b'&' | b'<' | b'>' | b'\\' | b'{' | b'}'
            )
    }) {
        return Err(format!("Site kök dizini geçersiz karakter içeriyor: '{trimmed}'"));
    }
    if trimmed.split('/').any(|seg| seg == "..") {
        return Err(format!("Site kök dizininde '..' kullanılamaz: '{trimmed}'"));
    }
    let normalized = normalize_posix_path(trimmed);
    if is_protected_docroot(&normalized) {
        return Err(format!("Korunan sistem dizini site kökü olarak kullanılamaz: '{normalized}'"));
    }
    Ok(normalized)
}

/// Güvenli rastgele alfanümerik parola üretir (kabuk/SQL enjeksiyon riski olmadan).
pub fn generate_secure_password(len: usize) -> String {
    const CHARSET: &[u8] = b"ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
    let target = len.max(12);
    let mut bytes = vec![0u8; target];
    OsRng.fill_bytes(&mut bytes);
    bytes
        .into_iter()
        .map(|b| CHARSET[(b as usize) % CHARSET.len()] as char)
        .collect()
}

/// Veritabanı parolasını güvenli biçimde doğrular (kontrol/SQL kaçış sorunu olan karakterleri reddeder).
pub fn validate_db_password(pw: &str) -> Result<(), String> {
    if pw.len() < 8 || pw.len() > 128 {
        return Err("Veritabanı parolası 8 ile 128 karakter arasında olmalıdır.".to_string());
    }
    if pw
        .bytes()
        .any(|b| b.is_ascii_control() || matches!(b, b'\'' | b'"' | b'\\' | b'\0'))
    {
        return Err("Veritabanı parolası tırnak, ters eğik çizgi veya kontrol karakteri içeremez.".to_string());
    }
    Ok(())
}

/// `openssl x509 -noout -enddate -issuer` çıktısını `(expires_at_iso, days_left, issuer)` olarak ayrıştırır.
pub fn parse_openssl_enddate_and_issuer(
    raw: &str,
) -> (Option<String>, Option<i64>, Option<String>) {
    parse_openssl_enddate_and_issuer_at(raw, Utc::now())
}

pub fn parse_openssl_enddate_and_issuer_at(
    raw: &str,
    now: chrono::DateTime<Utc>,
) -> (Option<String>, Option<i64>, Option<String>) {
    let mut expires_at: Option<String> = None;
    let mut days_left: Option<i64> = None;
    let mut issuer: Option<String> = None;

    for line in raw.lines() {
        let trimmed = line.trim();
        if let Some(val) = trimmed.strip_prefix("notAfter=") {
            if let Some(dt) = parse_openssl_asn1_datetime(val.trim()) {
                expires_at = Some(dt.format("%Y-%m-%d").to_string());
                days_left = Some((dt - now).num_days());
            }
        } else if let Some(val) = trimmed.strip_prefix("issuer=") {
            let cleaned = extract_issuer_label(val.trim());
            if !cleaned.is_empty() {
                issuer = Some(cleaned);
            }
        }
    }

    (expires_at, days_left, issuer)
}

fn parse_openssl_asn1_datetime(raw: &str) -> Option<chrono::DateTime<Utc>> {
    let tokens: Vec<&str> = raw.split_ascii_whitespace().collect();
    if tokens.len() < 4 {
        return None;
    }
    let month = match tokens[0].to_ascii_lowercase().as_str() {
        "jan" => 1,
        "feb" => 2,
        "mar" => 3,
        "apr" => 4,
        "may" => 5,
        "jun" => 6,
        "jul" => 7,
        "aug" => 8,
        "sep" => 9,
        "oct" => 10,
        "nov" => 11,
        "dec" => 12,
        _ => return None,
    };
    let day: u32 = tokens[1].parse().ok()?;
    let time = NaiveTime::parse_from_str(tokens[2], "%H:%M:%S").ok()?;
    let year: i32 = tokens[3].parse().ok()?;
    let date = NaiveDate::from_ymd_opt(year, month, day)?;
    let ndt = NaiveDateTime::new(date, time);
    Some(chrono::DateTime::<Utc>::from_naive_utc_and_offset(ndt, Utc))
}

fn extract_issuer_label(raw: &str) -> String {
    for part in raw.split(',') {
        let trimmed = part.trim();
        if let Some(cn) = trimmed
            .strip_prefix("CN=")
            .or_else(|| trimmed.strip_prefix("CN ="))
        {
            let value = cn.trim();
            if !value.is_empty() {
                return value.to_string();
            }
        }
    }
    for part in raw.split(',') {
        let trimmed = part.trim();
        if let Some(org) = trimmed
            .strip_prefix("O=")
            .or_else(|| trimmed.strip_prefix("O ="))
        {
            let value = org.trim();
            if !value.is_empty() {
                return value.to_string();
            }
        }
    }
    raw.to_string()
}

/// Sertifika listesini sitelerle alan adına/site adına göre eşleştirir.
pub fn attach_ssl_to_sites(sites: &mut [WebSiteItem], certs: &[WebSslCertItem]) {
    for site in sites.iter_mut() {
        let site_domain = site.domain.as_deref().unwrap_or(&site.name);
        if let Some(cert) = certs.iter().find(|c| {
            c.domain.eq_ignore_ascii_case(site_domain)
                || c.domain.eq_ignore_ascii_case(&site.name)
        }) {
            site.ssl_enabled = true;
            site.ssl_days_left = cert.days_left;
        }
    }
}

/// `pm2 jlist` JSON çıktısını `Pm2AppItem` listesine ayrıştırır.
pub fn parse_pm2_jlist(raw: &str) -> Vec<Pm2AppItem> {
    parse_pm2_jlist_at(raw, Utc::now().timestamp_millis().max(0) as u64)
}

pub fn parse_pm2_jlist_at(raw: &str, now_ms: u64) -> Vec<Pm2AppItem> {
    let trimmed = raw.trim();
    let mut parsed_items: Option<Vec<Value>> = None;
    for (idx, ch) in trimmed.char_indices() {
        if ch != '[' {
            continue;
        }
        let after = trimmed[idx + 1..].trim_start();
        if !(after.starts_with('{') || after.starts_with(']')) {
            continue;
        }
        if let Ok(Value::Array(items)) = serde_json::from_str::<Value>(&trimmed[idx..]) {
            parsed_items = Some(items);
            break;
        }
    }
    let Some(items) = parsed_items else {
        return Vec::new();
    };

    let mut apps = Vec::new();
    for item in items {
        let Some(name) = item.get("name").and_then(Value::as_str).map(str::trim) else {
            continue;
        };
        if name.is_empty() {
            continue;
        }
        let pm_id = item.get("pm_id").and_then(Value::as_u64).unwrap_or(0) as u32;
        let pid = item
            .get("pid")
            .and_then(Value::as_u64)
            .filter(|p| *p > 0)
            .map(|p| p as u32);
        let pm2_env = item.get("pm2_env");
        let monit = item.get("monit");

        let status = pm2_env
            .and_then(|e| e.get("status"))
            .and_then(Value::as_str)
            .unwrap_or("unknown")
            .to_string();
        let uptime_seconds = if status == "online" {
            pm2_env
                .and_then(|e| e.get("pm_uptime"))
                .and_then(Value::as_u64)
                .filter(|start_ms| now_ms >= *start_ms && *start_ms > 0)
                .map(|start_ms| (now_ms - start_ms) / 1000)
        } else {
            None
        };
        let restarts = pm2_env
            .and_then(|e| e.get("restart_time"))
            .and_then(Value::as_u64)
            .map(|n| n as u32);
        let memory_bytes = monit.and_then(|m| m.get("memory")).and_then(Value::as_u64);
        let cpu_percent = monit
            .and_then(|m| m.get("cpu"))
            .and_then(Value::as_f64)
            .map(|n| n as f32);

        apps.push(Pm2AppItem {
            name: name.to_string(),
            pm_id,
            status,
            pid,
            memory_bytes,
            cpu_percent,
            uptime_seconds,
            restarts,
        });
    }

    apps.sort_by_key(|a| a.pm_id);
    apps
}

/// Paylaşılan PM2 listeleme yardımcısı.
pub async fn list_pm2_apps(transport: &dyn SshTransport) -> Result<Vec<Pm2AppItem>, String> {
    let cmd = "command -v pm2 >/dev/null 2>&1 && pm2 jlist 2>/dev/null || echo '[]'";
    let out = tokio::time::timeout(Duration::from_secs(12), transport.exec(cmd))
        .await
        .map_err(|_| "PM2 listeleme zaman aşımına uğradı.".to_string())?
        .map_err(|e| e.to_string())?;
    Ok(parse_pm2_jlist(&out.stdout))
}

/// Paylaşılan PM2 aksiyon çalıştırıcısı (`start | stop | restart | delete`).
pub async fn run_pm2_action(
    transport: &dyn SshTransport,
    name: &str,
    action: &str,
) -> Result<WebActionResult, String> {
    validate_pm2_name(name)?;
    validate_pm2_action(action)?;
    let qname = shell_quote(name);
    let cmd = format!(
        "command -v pm2 >/dev/null 2>&1 || {{ echo 'PM2 kurulu değil' >&2; exit 127; }}; pm2 {action} {qname} 2>&1"
    );
    let out = tokio::time::timeout(Duration::from_secs(15), transport.exec(&cmd))
        .await
        .map_err(|_| format!("PM2 '{action}' işlemi zaman aşımına uğradı."))?
        .map_err(|e| e.to_string())?;
    let text = combine_output(&out.stdout, &out.stderr);
    let ok = out.exit_code == 0;
    Ok(WebActionResult {
        ok,
        message: if ok {
            format!("PM2 '{name}' için '{action}' işlemi tamamlandı.")
        } else {
            format!("PM2 '{name}' için '{action}' başarısız oldu.")
        },
        output: if text.is_empty() { None } else { Some(text) },
        backup_path: None,
        generated_password: None,
    })
}

/// Paylaşılan PM2 log okuyucusu.
pub async fn fetch_pm2_logs(
    transport: &dyn SshTransport,
    name: &str,
    lines: Option<u32>,
    prefer_pm2_files: bool,
) -> Result<WebSiteConfigResult, String> {
    validate_pm2_name(name)?;
    let clamped = lines.unwrap_or(120).clamp(10, 1000);
    let qname = shell_quote(name);
    let cmd = if prefer_pm2_files {
        format!(
            "HOME_DIR=\"${{HOME:-/data/data/com.termux/files/home}}\"; \
OUT=\"$HOME_DIR/.pm2/logs\"/{qname}-out.log; \
ERR=\"$HOME_DIR/.pm2/logs\"/{qname}-error.log; \
if [ -f \"$OUT\" ] || [ -f \"$ERR\" ]; then \
  printf '__LOG_PATH__=%s\\n' \"$OUT\"; \
  [ -f \"$OUT\" ] && {{ printf '=== STDOUT ===\\n'; tail -n {clamped} \"$OUT\" 2>&1; }}; \
  [ -f \"$ERR\" ] && {{ printf '\\n=== STDERR ===\\n'; tail -n {clamped} \"$ERR\" 2>&1; }}; \
elif command -v pm2 >/dev/null 2>&1; then \
  printf '__LOG_PATH__=pm2:%s\\n' {qname}; \
  pm2 logs {qname} --nostream --lines {clamped} 2>&1; \
else \
  echo '__PM2_MISSING__'; \
fi"
        )
    } else {
        format!(
            "if command -v pm2 >/dev/null 2>&1; then \
  printf '__LOG_PATH__=pm2:%s\\n' {qname}; \
  pm2 logs {qname} --nostream --lines {clamped} 2>&1; \
else \
  echo '__PM2_MISSING__'; \
fi"
        )
    };

    let out = tokio::time::timeout(Duration::from_secs(12), transport.exec(&cmd))
        .await
        .map_err(|_| "PM2 log okuma zaman aşımına uğradı.".to_string())?
        .map_err(|e| e.to_string())?;

    if out.stdout.contains("__PM2_MISSING__") {
        return Ok(WebSiteConfigResult {
            ok: false,
            path: format!("pm2:{name}"),
            content: "PM2 veya log dosyası bulunamadı.".to_string(),
        });
    }

    let mut path = format!("pm2:{name}");
    let mut lines_buf = Vec::new();
    for line in out.stdout.lines() {
        if let Some(p) = line.strip_prefix("__LOG_PATH__=") {
            if !p.trim().is_empty() {
                path = p.trim().to_string();
            }
            continue;
        }
        lines_buf.push(line);
    }
    let content = if lines_buf.is_empty() && !out.stderr.trim().is_empty() {
        out.stderr.trim().to_string()
    } else {
        lines_buf.join("\n")
    };

    Ok(WebSiteConfigResult {
        ok: out.exit_code == 0,
        path,
        content,
    })
}

/// Hedef sunucuda hangi web yığını sağlayıcısının bulunduğunu tespit eder.
pub async fn detect_provider(
    transport: &dyn SshTransport,
    is_termux: bool,
) -> Result<WebProviderKind, String> {
    if is_termux {
        return Ok(WebProviderKind::Termux);
    }

    let probe = r#"
printf '__WEB_PROBE__\n'
if [ -d /www/server/panel ] && { command -v bt >/dev/null 2>&1 || [ -f /www/server/panel/BT-Panel ]; }; then
  printf 'PROVIDER=aapanel\n'
  exit 0
fi
HAS_NATIVE=0
for bin in nginx caddy mariadb mysql psql certbot pm2; do
  if command -v "$bin" >/dev/null 2>&1; then
    HAS_NATIVE=1
    break
  fi
done
if [ -d /etc/nginx/sites-available ] || [ -f /etc/caddy/Caddyfile ]; then
  HAS_NATIVE=1
fi
if [ "$HAS_NATIVE" = "1" ]; then
  printf 'PROVIDER=native_linux\n'
else
  printf 'PROVIDER=none\n'
fi
"#;

    let out = tokio::time::timeout(Duration::from_secs(10), transport.exec(probe))
        .await
        .map_err(|_| "Web yığını sağlayıcı tespiti zaman aşımına uğradı.".to_string())?
        .map_err(|e| e.to_string())?;

    for line in out.stdout.lines() {
        if let Some(val) = line.trim().strip_prefix("PROVIDER=") {
            return Ok(match val.trim() {
                "aapanel" => WebProviderKind::Aapanel,
                "native_linux" => WebProviderKind::NativeLinux,
                "termux" => WebProviderKind::Termux,
                _ => WebProviderKind::None,
            });
        }
    }

    Ok(WebProviderKind::None)
}

fn build_provider(kind: WebProviderKind, ctx: &WebCallContext) -> Option<Box<dyn WebStackProvider>> {
    match kind {
        WebProviderKind::Aapanel => Some(Box::new(AaPanelProvider::new(ctx.clone()))),
        WebProviderKind::NativeLinux => Some(Box::new(NativeLinuxProvider)),
        WebProviderKind::Termux => Some(Box::new(TermuxWebProvider)),
        WebProviderKind::None => None,
    }
}

fn empty_overview() -> WebStackOverview {
    WebStackOverview {
        provider: WebProviderKind::None,
        access_mode: WebAccessMode::SshNative,
        provider_label: "Web yığını tespit edilmedi".to_string(),
        aapanel: None,
        web_server: None,
        db_engine: DbEngine::Unknown,
        pm2_installed: false,
        sites: Vec::new(),
        databases: Vec::new(),
        ssl_certs: Vec::new(),
        ftp_accounts: Vec::new(),
        pm2_apps: Vec::new(),
        capabilities: WebCapabilities::default(),
        notes: vec![
            "Bu sunucuda aaPanel, Nginx, Caddy, MariaDB/PostgreSQL veya PM2 tespit edilmedi. Paket Kataloğu üzerinden kurulum yapabilirsiniz."
                .to_string(),
        ],
    }
}

pub async fn get_overview(
    transport: &dyn SshTransport,
    ctx: &WebCallContext,
) -> Result<WebStackOverview, String> {
    let kind = detect_provider(transport, ctx.is_termux).await?;
    let Some(provider) = build_provider(kind, ctx) else {
        return Ok(empty_overview());
    };
    provider.inspect_overview(transport).await
}

pub async fn probe_aapanel_info(
    transport: &dyn SshTransport,
    ctx: &WebCallContext,
) -> Result<AaPanelInfo, String> {
    let provider = AaPanelProvider::new(ctx.clone());
    provider.probe_panel_info(transport).await
}

pub async fn site_create(
    transport: &dyn SshTransport,
    ctx: &WebCallContext,
    input: &WebSiteCreateInput,
) -> Result<WebActionResult, String> {
    let kind = detect_provider(transport, ctx.is_termux).await?;
    let provider = build_provider(kind, ctx)
        .ok_or_else(|| "Bu sunucuda desteklenen bir web sunucusu bulunamadı.".to_string())?;
    provider.create_site(transport, input).await
}

pub async fn site_toggle(
    transport: &dyn SshTransport,
    ctx: &WebCallContext,
    id: &str,
    enabled: bool,
) -> Result<WebActionResult, String> {
    let kind = detect_provider(transport, ctx.is_termux).await?;
    let provider = build_provider(kind, ctx)
        .ok_or_else(|| "Bu sunucuda desteklenen bir web sunucusu bulunamadı.".to_string())?;
    provider.toggle_site(transport, id, enabled).await
}

pub async fn site_delete(
    transport: &dyn SshTransport,
    ctx: &WebCallContext,
    id: &str,
    delete_files: bool,
) -> Result<WebActionResult, String> {
    let kind = detect_provider(transport, ctx.is_termux).await?;
    let provider = build_provider(kind, ctx)
        .ok_or_else(|| "Bu sunucuda desteklenen bir web sunucusu bulunamadı.".to_string())?;
    provider.delete_site(transport, id, delete_files).await
}

pub async fn site_get_config(
    transport: &dyn SshTransport,
    ctx: &WebCallContext,
    id: &str,
) -> Result<WebSiteConfigResult, String> {
    let kind = detect_provider(transport, ctx.is_termux).await?;
    let provider = build_provider(kind, ctx)
        .ok_or_else(|| "Bu sunucuda desteklenen bir web sunucusu bulunamadı.".to_string())?;
    provider.get_site_config(transport, id).await
}

pub async fn db_create(
    transport: &dyn SshTransport,
    ctx: &WebCallContext,
    input: &WebDbCreateInput,
) -> Result<WebActionResult, String> {
    let kind = detect_provider(transport, ctx.is_termux).await?;
    let provider = build_provider(kind, ctx)
        .ok_or_else(|| "Bu sunucuda desteklenen bir veritabanı motoru bulunamadı.".to_string())?;
    provider.create_database(transport, input).await
}

pub async fn db_delete(
    transport: &dyn SshTransport,
    ctx: &WebCallContext,
    name: &str,
    username: Option<&str>,
) -> Result<WebActionResult, String> {
    let kind = detect_provider(transport, ctx.is_termux).await?;
    let provider = build_provider(kind, ctx)
        .ok_or_else(|| "Bu sunucuda desteklenen bir veritabanı motoru bulunamadı.".to_string())?;
    provider.delete_database(transport, name, username).await
}

pub async fn db_backup(
    transport: &dyn SshTransport,
    ctx: &WebCallContext,
    name: &str,
) -> Result<WebActionResult, String> {
    let kind = detect_provider(transport, ctx.is_termux).await?;
    let provider = build_provider(kind, ctx)
        .ok_or_else(|| "Bu sunucuda desteklenen bir veritabanı motoru bulunamadı.".to_string())?;
    provider.backup_database(transport, name).await
}

pub async fn ssl_renew(
    transport: &dyn SshTransport,
    ctx: &WebCallContext,
    domain: &str,
) -> Result<WebActionResult, String> {
    let kind = detect_provider(transport, ctx.is_termux).await?;
    let provider = build_provider(kind, ctx)
        .ok_or_else(|| "Bu sunucuda SSL yönetimi desteklenmiyor.".to_string())?;
    provider.renew_cert(transport, domain).await
}

pub async fn ftp_create(
    transport: &dyn SshTransport,
    ctx: &WebCallContext,
    username: &str,
    password: Option<&str>,
    path: Option<&str>,
) -> Result<WebActionResult, String> {
    let kind = detect_provider(transport, ctx.is_termux).await?;
    let provider = build_provider(kind, ctx)
        .ok_or_else(|| "Bu sunucuda FTP yönetimi desteklenmiyor.".to_string())?;
    provider
        .create_ftp_account(transport, username, password, path)
        .await
}

pub async fn ftp_delete(
    transport: &dyn SshTransport,
    ctx: &WebCallContext,
    name: &str,
) -> Result<WebActionResult, String> {
    let kind = detect_provider(transport, ctx.is_termux).await?;
    let provider = build_provider(kind, ctx)
        .ok_or_else(|| "Bu sunucuda FTP yönetimi desteklenmiyor.".to_string())?;
    provider.delete_ftp_account(transport, name).await
}

pub async fn pm2_action(
    transport: &dyn SshTransport,
    ctx: &WebCallContext,
    name: &str,
    action: &str,
) -> Result<WebActionResult, String> {
    let kind = detect_provider(transport, ctx.is_termux).await?;
    let provider = build_provider(kind, ctx)
        .ok_or_else(|| "Bu sunucuda PM2 yönetimi desteklenmiyor.".to_string())?;
    provider.pm2_action(transport, name, action).await
}

pub async fn pm2_logs(
    transport: &dyn SshTransport,
    ctx: &WebCallContext,
    name: &str,
    lines: Option<u32>,
) -> Result<WebSiteConfigResult, String> {
    let kind = detect_provider(transport, ctx.is_termux).await?;
    let provider = build_provider(kind, ctx)
        .ok_or_else(|| "Bu sunucuda PM2 yönetimi desteklenmiyor.".to_string())?;
    provider.pm2_logs(transport, name, lines).await
}

#[cfg(test)]
mod tests {
    use super::*;
    use chrono::TimeZone;

    #[test]
    fn validators_reject_shell_injection_and_traversal() {
        assert!(validate_site_name("ornek.com").is_ok());
        assert!(validate_site_name("api_v2-prod").is_ok());
        assert!(validate_site_name("../etc").is_err());
        assert!(validate_site_name("site;rm -rf /").is_err());
        assert!(validate_site_name("-bad").is_err());

        assert!(validate_domain("sub.example.com").is_ok());
        assert!(validate_domain("example..com").is_err());
        assert!(validate_domain("-bad.com").is_err());
        assert!(validate_domain("bad.com;id").is_err());

        assert!(validate_db_identifier("app_db_1").is_ok());
        assert!(validate_db_identifier("1invalid").is_err());
        assert!(validate_db_identifier("db;DROP TABLE x").is_err());
        assert!(ensure_not_system_db("mysql").is_err());
        assert!(ensure_not_system_db("app_db").is_ok());

        assert!(validate_ftp_username("ftp_user.1").is_ok());
        assert!(validate_ftp_username("a").is_err());
        assert!(validate_ftp_username("bad/user").is_err());

        assert!(validate_pm2_name("next-web").is_ok());
        assert!(validate_pm2_name("app$(id)").is_err());
        assert!(validate_pm2_action("restart").is_ok());
        assert!(validate_pm2_action("killall").is_err());

        assert!(validate_port(80, false).is_ok());
        assert!(validate_port(0, false).is_err());
        assert!(validate_port(80, true).is_err());
        assert!(validate_port(8022, true).is_err());
        assert!(validate_port(8080, true).is_err());
        assert!(validate_port(8090, true).is_err());
        assert!(validate_port(7681, true).is_err());
        assert!(validate_port(8100, true).is_ok());

        assert!(validate_proxy_target("http://127.0.0.1:3000").is_ok());
        assert!(validate_proxy_target("https://app.internal:8443/api").is_ok());
        assert!(validate_proxy_target("ftp://127.0.0.1").is_err());
        assert!(validate_proxy_target("http://127.0.0.1:3000;id").is_err());

        assert!(validate_docroot("/var/www/site1").is_ok());
        assert!(validate_docroot("/var/www").is_err());
        assert!(validate_docroot("/www/wwwroot").is_err());
        assert!(validate_docroot("/var/www/../etc").is_err());
        assert!(validate_docroot("relative/path").is_err());
        assert!(is_protected_docroot("/data/data/com.termux/files/home/www"));
    }

    #[test]
    fn openssl_enddate_and_issuer_parser_computes_days_left() {
        let now = Utc.with_ymd_and_hms(2026, 12, 19, 12, 0, 0).unwrap();
        let raw = "notAfter=Jan  8 12:00:00 2027 GMT\nissuer=C = US, O = Let's Encrypt, CN = R11\n";
        let (expires_at, days_left, issuer) = parse_openssl_enddate_and_issuer_at(raw, now);
        assert_eq!(expires_at.as_deref(), Some("2027-01-08"));
        assert_eq!(days_left, Some(20));
        assert_eq!(issuer.as_deref(), Some("R11"));
    }

    #[test]
    fn pm2_jlist_parser_skips_banner_and_extracts_metrics() {
        let raw = r#"[PM2] Spawning PM2 daemon
[{"name":"api","pm_id":0,"pid":4210,"pm2_env":{"status":"online","pm_uptime":1000000,"restart_time":2},"monit":{"memory":104857600,"cpu":1.5}},
 {"name":"worker","pm_id":1,"pid":0,"pm2_env":{"status":"stopped","restart_time":0},"monit":{"memory":0,"cpu":0}}]"#;
        let apps = parse_pm2_jlist_at(raw, 1065000);
        assert_eq!(apps.len(), 2);
        assert_eq!(apps[0].name, "api");
        assert_eq!(apps[0].status, "online");
        assert_eq!(apps[0].pid, Some(4210));
        assert_eq!(apps[0].uptime_seconds, Some(65));
        assert_eq!(apps[0].memory_bytes, Some(104857600));
        assert_eq!(apps[0].cpu_percent, Some(1.5));
        assert_eq!(apps[1].status, "stopped");
        assert_eq!(apps[1].pid, None);
    }
}
