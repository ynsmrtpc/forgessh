use std::collections::HashSet;
use std::time::Duration;

use async_trait::async_trait;
use base64::engine::general_purpose::STANDARD as BASE64;
use base64::Engine as _;
use chrono::Utc;

use crate::models::{
    DbEngine, Pm2AppItem, WebAccessMode, WebActionResult, WebCapabilities, WebDatabaseItem,
    WebDbCreateInput, WebFtpItem, WebProviderKind, WebSiteConfigResult, WebSiteCreateInput,
    WebSiteItem, WebSiteType, WebSslCertItem, WebStackOverview,
};
use crate::ssh::transport::SshTransport;

use super::traits::{
    WebDatabaseManager, WebFtpManager, WebPm2Manager, WebSiteManager, WebSslManager,
    WebStackProvider,
};
use super::{
    attach_ssl_to_sites, combine_output, ensure_not_system_db, fetch_pm2_logs,
    generate_secure_password, gzip_backup_pipeline, list_pm2_apps, parse_openssl_enddate_and_issuer, run_pm2_action,
    shell_quote, validate_db_identifier, validate_db_password, validate_docroot, validate_domain,
    validate_php_version, validate_port, validate_proxy_target, validate_site_name,
    DB_BACKUP_TIMEOUT,
};

const NATIVE_LINUX_PROBE_CMD: &str = r#"
printf '__NATIVE_PROBE__\n'
if command -v nginx >/dev/null 2>&1; then
  printf 'WEBSERVER=nginx\n'
  printf 'NGINX=1\n'
elif command -v caddy >/dev/null 2>&1; then
  printf 'WEBSERVER=caddy\n'
  printf 'NGINX=0\n'
else
  printf 'NGINX=0\n'
fi
if command -v caddy >/dev/null 2>&1; then printf 'CADDY=1\n'; else printf 'CADDY=0\n'; fi
if command -v certbot >/dev/null 2>&1; then printf 'CERTBOT=1\n'; else printf 'CERTBOT=0\n'; fi
if command -v pm2 >/dev/null 2>&1; then printf 'PM2=1\n'; else printf 'PM2=0\n'; fi
DB_BIN=""
if command -v mariadb >/dev/null 2>&1; then
  printf 'DB_ENGINE=mariadb\n'
  DB_BIN=mariadb
elif command -v mysql >/dev/null 2>&1; then
  printf 'DB_ENGINE=mysql\n'
  DB_BIN=mysql
elif command -v psql >/dev/null 2>&1; then
  printf 'DB_ENGINE=postgresql\n'
  DB_BIN=psql
else
  printf 'DB_ENGINE=unknown\n'
fi
printf '__NGINX_ENABLED__\n'
if [ -d /etc/nginx/sites-enabled ]; then
  for f in /etc/nginx/sites-enabled/*; do
    [ -e "$f" ] || [ -L "$f" ] || continue
    printf '%s\n' "$(basename "$f")"
  done
fi
printf '__NGINX_SITES__\n'
if [ -d /etc/nginx/sites-available ]; then
  for f in /etc/nginx/sites-available/*; do
    [ -f "$f" ] || continue
    name="$(basename "$f")"
    printf '__SITE__=%s|%s\n' "$name" "$f"
    head -n 80 "$f" 2>/dev/null || true
  done
fi
printf '__CADDYFILE__\n'
if [ -f /etc/caddy/Caddyfile ]; then
  head -n 160 /etc/caddy/Caddyfile 2>/dev/null || true
fi
printf '__DATABASES__\n'
if [ "$DB_BIN" = "mariadb" ] || [ "$DB_BIN" = "mysql" ]; then
  "$DB_BIN" --batch --skip-column-names -e "SELECT s.SCHEMA_NAME, COALESCE(SUM(t.DATA_LENGTH + t.INDEX_LENGTH),0), COUNT(t.TABLE_NAME) FROM information_schema.SCHEMATA s LEFT JOIN information_schema.TABLES t ON s.SCHEMA_NAME=t.TABLE_SCHEMA WHERE s.SCHEMA_NAME NOT IN ('information_schema','performance_schema','mysql','sys') GROUP BY s.SCHEMA_NAME ORDER BY s.SCHEMA_NAME;" 2>/dev/null || true
elif [ "$DB_BIN" = "psql" ]; then
  su - postgres -c "psql -t -A -F '|' -c \"SELECT d.datname, pg_database_size(d.datname), 0 FROM pg_database d WHERE d.datistemplate = false AND d.datname != 'postgres' ORDER BY d.datname;\"" 2>/dev/null || true
fi
printf '__CERTS__\n'
if command -v openssl >/dev/null 2>&1 && [ -d /etc/letsencrypt/live ]; then
  for cert in /etc/letsencrypt/live/*/fullchain.pem; do
    [ -f "$cert" ] || continue
    dom="$(basename "$(dirname "$cert")")"
    printf '__CERT__=%s|%s\n' "$dom" "$cert"
    openssl x509 -noout -enddate -issuer -in "$cert" 2>/dev/null || true
  done
fi
printf '__NATIVE_END__\n'
"#;

#[derive(Debug, Default)]
struct NativeLinuxSnapshot {
    web_server: Option<String>,
    nginx_installed: bool,
    caddy_installed: bool,
    certbot_installed: bool,
    pm2_installed: bool,
    db_engine: DbEngine,
    sites: Vec<WebSiteItem>,
    databases: Vec<WebDatabaseItem>,
    ssl_certs: Vec<WebSslCertItem>,
}

/// Nginx `server { ... }` bloğundan temel meta verileri ayrıştırır.
pub(crate) fn parse_nginx_vhost_block(
    name: &str,
    content: &str,
    enabled: bool,
    source: WebProviderKind,
) -> WebSiteItem {
    let mut port: Option<u16> = None;
    let mut domain: Option<String> = None;
    let mut root_path: Option<String> = None;
    let mut proxy_target: Option<String> = None;
    let mut php_version: Option<String> = None;
    let mut is_php = false;
    let mut ssl_enabled = false;

    for raw_line in content.lines() {
        let line = raw_line.split('#').next().unwrap_or("").trim();
        if line.is_empty() {
            continue;
        }
        let cleaned = line.trim_end_matches(';').trim();
        if let Some(rest) = cleaned.strip_prefix("listen ") {
            let first = rest.split_whitespace().next().unwrap_or("");
            let port_str = first.rsplit(':').next().unwrap_or(first);
            if let Ok(p) = port_str.parse::<u16>() {
                if port.is_none() || p == 443 {
                    port = Some(p);
                }
            }
            if rest.contains("ssl") {
                ssl_enabled = true;
            }
        } else if let Some(rest) = cleaned.strip_prefix("server_name ") {
            if let Some(first_dom) = rest.split_whitespace().find(|s| *s != "_") {
                domain = Some(first_dom.to_string());
            }
        } else if let Some(rest) = cleaned.strip_prefix("root ") {
            let r = rest.trim();
            if !r.is_empty() {
                root_path = Some(r.to_string());
            }
        } else if let Some(rest) = cleaned.strip_prefix("proxy_pass ") {
            let target = rest.trim();
            if !target.is_empty() {
                proxy_target = Some(target.to_string());
            }
        } else if cleaned.contains("fastcgi_pass") || cleaned.contains("php.inc") {
            is_php = true;
            let search = cleaned.rsplit('/').next().unwrap_or(cleaned);
            let mut offset = 0;
            while let Some(rel) = search[offset..].find("php") {
                let tail = &search[offset + rel + 3..];
                let ver: String = tail
                    .chars()
                    .take_while(|c| c.is_ascii_digit() || *c == '.')
                    .collect();
                if ver.chars().any(|c| c.is_ascii_digit()) {
                    php_version = Some(ver);
                    break;
                }
                offset += rel + 3;
            }
        } else if cleaned.starts_with("ssl_certificate ") {
            ssl_enabled = true;
        }
    }

    let site_type = if proxy_target.is_some() {
        WebSiteType::Proxy
    } else if is_php {
        WebSiteType::Php
    } else {
        WebSiteType::Static
    };

    WebSiteItem {
        id: name.to_string(),
        name: name.to_string(),
        domain,
        port,
        site_type,
        root_path,
        proxy_target,
        enabled,
        php_version,
        ssl_enabled,
        ssl_days_left: None,
        source,
    }
}

/// Salt-okunur Caddyfile site başlıklarını çıkarır (`id = "caddy:<host>"`).
pub(crate) fn parse_caddyfile_sites(content: &str) -> Vec<WebSiteItem> {
    let mut sites = Vec::new();
    let mut depth: i32 = 0;

    for raw_line in content.lines() {
        let line = raw_line.split('#').next().unwrap_or("").trim();
        if line.is_empty() {
            continue;
        }
        if depth == 0 && line.ends_with('{') {
            let header = line.trim_end_matches('{').trim();
            if !header.is_empty() && !header.starts_with(':') {
                let first_host = header.split(',').next().unwrap_or(header).trim();
                let clean = first_host
                    .strip_prefix("https://")
                    .or_else(|| first_host.strip_prefix("http://"))
                    .unwrap_or(first_host);
                let is_https = first_host.starts_with("https://") || !first_host.starts_with("http://");
                sites.push(WebSiteItem {
                    id: format!("caddy:{clean}"),
                    name: clean.to_string(),
                    domain: Some(clean.to_string()),
                    port: Some(if is_https { 443 } else { 80 }),
                    site_type: WebSiteType::Proxy,
                    root_path: None,
                    proxy_target: None,
                    enabled: true,
                    php_version: None,
                    ssl_enabled: is_https,
                    ssl_days_left: None,
                    source: WebProviderKind::NativeLinux,
                });
            }
        }
        depth += line.matches('{').count() as i32;
        depth -= line.matches('}').count() as i32;
        if depth < 0 {
            depth = 0;
        }
    }

    sites
}

/// Doğrulanmış girdilerle güvenli Nginx site yapılandırması üretir.
pub(crate) fn render_nginx_vhost(
    domain: &str,
    port: u16,
    site_type: WebSiteType,
    root_path: &str,
    proxy_target: Option<&str>,
    php_version: Option<&str>,
) -> String {
    match site_type {
        WebSiteType::Static => format!(
            "server {{\n    listen {port};\n    server_name {domain};\n    root {root_path};\n    index index.html index.htm;\n\n    location / {{\n        try_files $uri $uri/ =404;\n    }}\n}}\n"
        ),
        WebSiteType::Php => {
            let sock = match php_version {
                Some(v) if !v.trim().is_empty() => format!("/run/php/php{}-fpm.sock", v.trim()),
                _ => "/run/php/php-fpm.sock".to_string(),
            };
            format!(
                "server {{\n    listen {port};\n    server_name {domain};\n    root {root_path};\n    index index.php index.html;\n\n    location / {{\n        try_files $uri $uri/ /index.php?$query_string;\n    }}\n\n    location ~ \\.php$ {{\n        include snippets/fastcgi-php.conf;\n        fastcgi_pass unix:{sock};\n    }}\n}}\n"
            )
        }
        WebSiteType::Proxy => {
            let target = proxy_target.unwrap_or("http://127.0.0.1:3000");
            format!(
                "server {{\n    listen {port};\n    server_name {domain};\n\n    location / {{\n        proxy_pass {target};\n        proxy_set_header Host $host;\n        proxy_set_header X-Real-IP $remote_addr;\n        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;\n        proxy_set_header X-Forwarded-Proto $scheme;\n    }}\n}}\n"
            )
        }
    }
}

fn parse_native_snapshot(raw: &str) -> NativeLinuxSnapshot {
    let mut snap = NativeLinuxSnapshot::default();
    let mut section = "meta";
    let mut enabled_names: HashSet<String> = HashSet::new();
    let mut current_site: Option<(String, String)> = None;
    let mut caddy_buf = String::new();
    let mut current_cert: Option<(String, String, String)> = None;

    let flush_site = |snap: &mut NativeLinuxSnapshot,
                      enabled_names: &HashSet<String>,
                      slot: &mut Option<(String, String)>| {
        if let Some((name, body)) = slot.take() {
            let enabled = enabled_names.contains(&name);
            snap.sites.push(parse_nginx_vhost_block(
                &name,
                &body,
                enabled,
                WebProviderKind::NativeLinux,
            ));
        }
    };
    let flush_cert = |snap: &mut NativeLinuxSnapshot, slot: &mut Option<(String, String, String)>| {
        if let Some((dom, path, buf)) = slot.take() {
            let (expires_at, days_left, issuer) = parse_openssl_enddate_and_issuer(&buf);
            snap.ssl_certs.push(WebSslCertItem {
                domain: dom,
                issuer,
                expires_at,
                days_left,
                cert_path: path,
                source: WebProviderKind::NativeLinux,
            });
        }
    };

    for line in raw.lines() {
        let trimmed = line.trim();
        match trimmed {
            "__NATIVE_PROBE__" => {
                section = "meta";
                continue;
            }
            "__NGINX_ENABLED__" => {
                section = "enabled";
                continue;
            }
            "__NGINX_SITES__" => {
                section = "sites";
                continue;
            }
            "__CADDYFILE__" => {
                flush_site(&mut snap, &enabled_names, &mut current_site);
                section = "caddy";
                continue;
            }
            "__DATABASES__" => {
                section = "databases";
                continue;
            }
            "__CERTS__" => {
                section = "certs";
                continue;
            }
            "__NATIVE_END__" => {
                flush_cert(&mut snap, &mut current_cert);
                break;
            }
            _ => {}
        }

        if trimmed.is_empty() {
            continue;
        }

        match section {
            "meta" => {
                if let Some((k, v)) = trimmed.split_once('=') {
                    match k.trim() {
                        "WEBSERVER" if !v.trim().is_empty() => {
                            snap.web_server = Some(v.trim().to_string())
                        }
                        "NGINX" => snap.nginx_installed = v.trim() == "1",
                        "CADDY" => snap.caddy_installed = v.trim() == "1",
                        "CERTBOT" => snap.certbot_installed = v.trim() == "1",
                        "PM2" => snap.pm2_installed = v.trim() == "1",
                        "DB_ENGINE" => {
                            snap.db_engine = match v.trim() {
                                "mariadb" => DbEngine::Mariadb,
                                "mysql" => DbEngine::Mysql,
                                "postgresql" => DbEngine::Postgresql,
                                _ => DbEngine::Unknown,
                            };
                        }
                        _ => {}
                    }
                }
            }
            "enabled" => {
                enabled_names.insert(trimmed.to_string());
            }
            "sites" => {
                if let Some(rest) = trimmed.strip_prefix("__SITE__=") {
                    flush_site(&mut snap, &enabled_names, &mut current_site);
                    if let Some((name, _path)) = rest.split_once('|') {
                        current_site = Some((name.trim().to_string(), String::new()));
                    }
                } else if let Some((_, ref mut body)) = current_site {
                    body.push_str(line);
                    body.push('\n');
                }
            }
            "caddy" => {
                caddy_buf.push_str(line);
                caddy_buf.push('\n');
            }
            "databases" => {
                let delimiter = if trimmed.contains('\t') { '\t' } else { '|' };
                let parts: Vec<&str> = trimmed.splitn(3, delimiter).collect();
                if let Some(name) = parts.first().map(|s| s.trim()).filter(|s| !s.is_empty()) {
                    let size_bytes = parts.get(1).and_then(|s| s.trim().parse::<u64>().ok());
                    let table_count = parts.get(2).and_then(|s| s.trim().parse::<u64>().ok());
                    snap.databases.push(WebDatabaseItem {
                        name: name.to_string(),
                        engine: snap.db_engine,
                        username: None,
                        host: Some("localhost".to_string()),
                        size_bytes,
                        table_count,
                        source: WebProviderKind::NativeLinux,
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
    flush_site(&mut snap, &enabled_names, &mut current_site);
    flush_cert(&mut snap, &mut current_cert);

    if !caddy_buf.trim().is_empty() {
        snap.sites.extend(parse_caddyfile_sites(&caddy_buf));
    }

    attach_ssl_to_sites(&mut snap.sites, &snap.ssl_certs);
    snap
}

/// Standart Ubuntu/Debian (aaPanel olmayan) web yığını sağlayıcısı.
pub struct NativeLinuxProvider;

impl NativeLinuxProvider {
    async fn read_snapshot(
        &self,
        transport: &dyn SshTransport,
    ) -> Result<NativeLinuxSnapshot, String> {
        let out = tokio::time::timeout(
            Duration::from_secs(15),
            transport.exec(NATIVE_LINUX_PROBE_CMD),
        )
        .await
        .map_err(|_| "Linux web yığını keşfi zaman aşımına uğradı.".to_string())?
        .map_err(|e| e.to_string())?;
        Ok(parse_native_snapshot(&out.stdout))
    }
}

#[async_trait]
impl WebSiteManager for NativeLinuxProvider {
    async fn list_sites(&self, transport: &dyn SshTransport) -> Result<Vec<WebSiteItem>, String> {
        Ok(self.read_snapshot(transport).await?.sites)
    }

    async fn create_site(
        &self,
        transport: &dyn SshTransport,
        input: &WebSiteCreateInput,
    ) -> Result<WebActionResult, String> {
        validate_site_name(&input.name)?;
        let domain = input.domain.as_deref().unwrap_or(&input.name);
        validate_domain(domain)?;
        let port = input.port.unwrap_or(80);
        validate_port(port, false)?;
        let docroot = match input.root_path.as_deref() {
            Some(p) if !p.trim().is_empty() => validate_docroot(p)?,
            _ => format!("/var/www/{}", input.name),
        };
        if let Some(ref target) = input.proxy_target {
            if !target.trim().is_empty() {
                validate_proxy_target(target)?;
            }
        }
        if let Some(ref ver) = input.php_version {
            if !ver.trim().is_empty() {
                validate_php_version(ver)?;
            }
        }

        let conf = render_nginx_vhost(
            domain,
            port,
            input.site_type,
            &docroot,
            input.proxy_target.as_deref(),
            input.php_version.as_deref(),
        );
        let b64 = BASE64.encode(conf.as_bytes());
        let qname = shell_quote(&input.name);
        let qroot = shell_quote(&docroot);
        let mkdir_part = if input.site_type == WebSiteType::Proxy {
            String::new()
        } else {
            format!("mkdir -p {qroot} && ")
        };

        let cmd = format!(
            "command -v nginx >/dev/null 2>&1 || {{ echo 'Nginx kurulu değil' >&2; exit 127; }}; \
AVAIL=\"/etc/nginx/sites-available\"/{qname}; \
ENAB=\"/etc/nginx/sites-enabled\"/{qname}; \
if [ -e \"$AVAIL\" ]; then echo 'Bu isimde bir site yapılandırması zaten mevcut.' >&2; exit 1; fi; \
{mkdir_part}printf '%s' {qb64} | base64 -d > \"$AVAIL\" && ln -sf \"$AVAIL\" \"$ENAB\"; \
if nginx -t 2>&1; then \
  systemctl reload nginx 2>&1; \
else \
  rm -f \"$ENAB\" \"$AVAIL\"; \
  echo '__ROLLBACK__'; \
  exit 1; \
fi",
            qb64 = shell_quote(&b64)
        );

        let out = tokio::time::timeout(Duration::from_secs(20), transport.exec(&cmd))
            .await
            .map_err(|_| "Nginx site oluşturma zaman aşımına uğradı.".to_string())?
            .map_err(|e| e.to_string())?;
        let text = combine_output(&out.stdout, &out.stderr);
        let ok = out.exit_code == 0;
        let message = if ok {
            format!("Nginx sitesi '{}' oluşturuldu ve etkinleştirildi.", input.name)
        } else if out.stdout.contains("__ROLLBACK__") {
            "Nginx yapılandırma testi başarısız olduğu için değişiklik otomatik geri alındı."
                .to_string()
        } else {
            format!("Nginx sitesi '{}' oluşturulamadı.", input.name)
        };
        Ok(WebActionResult {
            ok,
            message,
            output: if text.is_empty() { None } else { Some(text) },
            backup_path: None,
            generated_password: None,
        })
    }

    async fn toggle_site(
        &self,
        transport: &dyn SshTransport,
        id: &str,
        enabled: bool,
    ) -> Result<WebActionResult, String> {
        if id.starts_with("caddy:") {
            return Err("Caddyfile siteleri şu an yalnızca salt-okunur görüntülenebilir.".to_string());
        }
        validate_site_name(id)?;
        let qname = shell_quote(id);
        let cmd = if enabled {
            format!(
                "AVAIL=\"/etc/nginx/sites-available\"/{qname}; ENAB=\"/etc/nginx/sites-enabled\"/{qname}; \
[ -f \"$AVAIL\" ] || {{ echo 'Site dosyası bulunamadı.' >&2; exit 1; }}; \
ln -sf \"$AVAIL\" \"$ENAB\"; \
if nginx -t 2>&1; then systemctl reload nginx 2>&1; else rm -f \"$ENAB\"; echo '__ROLLBACK__'; exit 1; fi"
            )
        } else {
            format!(
                "AVAIL=\"/etc/nginx/sites-available\"/{qname}; ENAB=\"/etc/nginx/sites-enabled\"/{qname}; \
[ -e \"$ENAB\" ] || [ -L \"$ENAB\" ] || {{ echo 'Site zaten devre dışı.' >&2; exit 0; }}; \
rm -f \"$ENAB\"; \
if nginx -t 2>&1; then systemctl reload nginx 2>&1; else ln -sf \"$AVAIL\" \"$ENAB\"; echo '__ROLLBACK__'; exit 1; fi"
            )
        };

        let out = tokio::time::timeout(Duration::from_secs(15), transport.exec(&cmd))
            .await
            .map_err(|_| "Nginx site durumu değiştirilirken zaman aşımı.".to_string())?
            .map_err(|e| e.to_string())?;
        let text = combine_output(&out.stdout, &out.stderr);
        let ok = out.exit_code == 0;
        let message = if ok {
            if enabled {
                format!("'{id}' sitesi etkinleştirildi.")
            } else {
                format!("'{id}' sitesi devre dışı bırakıldı.")
            }
        } else if out.stdout.contains("__ROLLBACK__") {
            "nginx -t başarısız olduğu için önceki durum geri yüklendi.".to_string()
        } else {
            format!("'{id}' site durumu değiştirilemedi.")
        };
        Ok(WebActionResult {
            ok,
            message,
            output: if text.is_empty() { None } else { Some(text) },
            backup_path: None,
            generated_password: None,
        })
    }

    async fn delete_site(
        &self,
        transport: &dyn SshTransport,
        id: &str,
        delete_files: bool,
    ) -> Result<WebActionResult, String> {
        if id.starts_with("caddy:") {
            return Err("Caddyfile siteleri şu an yalnızca salt-okunur görüntülenebilir.".to_string());
        }
        validate_site_name(id)?;
        let root_to_delete = if delete_files {
            let snap = self.read_snapshot(transport).await?;
            match snap.sites.iter().find(|s| s.id == id).and_then(|s| s.root_path.clone()) {
                Some(r) => Some(validate_docroot(&r)?),
                None => None,
            }
        } else {
            None
        };

        let qname = shell_quote(id);
        let rm_files_cmd = match root_to_delete {
            Some(ref path) => format!(" && rm -rf {}", shell_quote(path)),
            None => String::new(),
        };
        let cmd = format!(
            "AVAIL=\"/etc/nginx/sites-available\"/{qname}; \
ENAB=\"/etc/nginx/sites-enabled\"/{qname}; \
WAS_ENABLED=0; [ -e \"$ENAB\" ] || [ -L \"$ENAB\" ] && WAS_ENABLED=1; \
BACKUP=\"\"; \
if [ -f \"$AVAIL\" ]; then \
  BACKUP=\"$(mktemp /tmp/forgessh-nginx-del.XXXXXX)\"; \
  trap 'rm -f \"$BACKUP\"' EXIT; \
  cp -a \"$AVAIL\" \"$BACKUP\"; \
fi; \
rm -f \"$ENAB\" \"$AVAIL\"; \
if nginx -t 2>&1; then \
  systemctl reload nginx 2>&1{rm_files_cmd}; \
else \
  [ -n \"$BACKUP\" ] && [ -f \"$BACKUP\" ] && cp -a \"$BACKUP\" \"$AVAIL\"; \
  [ \"$WAS_ENABLED\" = \"1\" ] && [ -f \"$AVAIL\" ] && ln -sf \"$AVAIL\" \"$ENAB\"; \
  echo '__ROLLBACK__'; \
  exit 1; \
fi"
        );
        let out = tokio::time::timeout(Duration::from_secs(15), transport.exec(&cmd))
            .await
            .map_err(|_| "Nginx site silinirken zaman aşımı.".to_string())?
            .map_err(|e| e.to_string())?;
        let text = combine_output(&out.stdout, &out.stderr);
        let ok = out.exit_code == 0;
        Ok(WebActionResult {
            ok,
            message: if ok {
                format!("'{id}' sitesi silindi.")
            } else if out.stdout.contains("__ROLLBACK__") {
                "nginx -t başarısız olduğu için site yapılandırması ve sembolik bağ geri yüklendi."
                    .to_string()
            } else {
                format!("'{id}' sitesi silinemedi.")
            },
            output: if text.is_empty() { None } else { Some(text) },
            backup_path: None,
            generated_password: None,
        })
    }

    async fn get_site_config(
        &self,
        transport: &dyn SshTransport,
        id: &str,
    ) -> Result<WebSiteConfigResult, String> {
        let path = if id.starts_with("caddy:") {
            "/etc/caddy/Caddyfile".to_string()
        } else {
            validate_site_name(id)?;
            format!("/etc/nginx/sites-available/{id}")
        };
        let cmd = format!(
            "if [ -f {qp} ]; then cat {qp}; else echo '__MISSING__'; fi",
            qp = shell_quote(&path)
        );
        let out = tokio::time::timeout(Duration::from_secs(10), transport.exec(&cmd))
            .await
            .map_err(|_| "Site yapılandırması okunurken zaman aşımı.".to_string())?
            .map_err(|e| e.to_string())?;
        if out.stdout.contains("__MISSING__") {
            return Ok(WebSiteConfigResult {
                ok: false,
                path,
                content: "Yapılandırma dosyası bulunamadı.".to_string(),
            });
        }
        Ok(WebSiteConfigResult {
            ok: out.exit_code == 0,
            path,
            content: out.stdout,
        })
    }
}

#[async_trait]
impl WebDatabaseManager for NativeLinuxProvider {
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
        let default_user = format!("{}_user", input.name);
        let username = input
            .username
            .as_deref()
            .filter(|s| !s.trim().is_empty())
            .unwrap_or(&default_user);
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
        let cmd = match snap.db_engine {
            DbEngine::Mariadb | DbEngine::Mysql => {
                let bin = if snap.db_engine == DbEngine::Mariadb {
                    "mariadb"
                } else {
                    "mysql"
                };
                let sql = format!(
                    "CREATE DATABASE `{db}` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci; CREATE USER IF NOT EXISTS '{user}'@'localhost' IDENTIFIED BY '{pw}'; GRANT ALL PRIVILEGES ON `{db}`.* TO '{user}'@'localhost'; FLUSH PRIVILEGES;",
                    db = input.name,
                    user = username,
                    pw = password
                );
                format!("{bin} -e {} 2>&1", shell_quote(&sql))
            }
            DbEngine::Postgresql => {
                let sql = format!(
                    "CREATE USER \"{user}\" WITH PASSWORD '{pw}'; CREATE DATABASE \"{db}\" OWNER \"{user}\";",
                    db = input.name,
                    user = username,
                    pw = password
                );
                format!("su - postgres -c {} 2>&1", shell_quote(&format!("psql -v ON_ERROR_STOP=1 -c {}", shell_quote(&sql))))
            }
            DbEngine::Unknown => {
                return Err("Sunucuda MariaDB, MySQL veya PostgreSQL istemcisi bulunamadı.".to_string());
            }
        };

        let out = tokio::time::timeout(Duration::from_secs(20), transport.exec(&cmd))
            .await
            .map_err(|_| "Veritabanı oluşturma zaman aşımına uğradı.".to_string())?
            .map_err(|e| e.to_string())?;
        let text = combine_output(&out.stdout, &out.stderr);
        let ok = out.exit_code == 0;
        Ok(WebActionResult {
            ok,
            message: if ok {
                format!("Veritabanı '{}' ve kullanıcı '{}' oluşturuldu.", input.name, username)
            } else {
                format!("Veritabanı '{}' oluşturulamadı.", input.name)
            },
            output: if text.is_empty() { None } else { Some(text) },
            backup_path: None,
            generated_password: if ok { generated } else { None },
        })
    }

    async fn delete_database(
        &self,
        transport: &dyn SshTransport,
        name: &str,
        username: Option<&str>,
    ) -> Result<WebActionResult, String> {
        validate_db_identifier(name)?;
        ensure_not_system_db(name)?;
        if let Some(u) = username.filter(|s| !s.trim().is_empty()) {
            validate_db_identifier(u)?;
        }

        let snap = self.read_snapshot(transport).await?;
        let cmd = match snap.db_engine {
            DbEngine::Mariadb | DbEngine::Mysql => {
                let bin = if snap.db_engine == DbEngine::Mariadb {
                    "mariadb"
                } else {
                    "mysql"
                };
                let mut sql = format!("DROP DATABASE IF EXISTS `{name}`;");
                if let Some(u) = username.filter(|s| !s.trim().is_empty()) {
                    sql.push_str(&format!(" DROP USER IF EXISTS '{u}'@'localhost';"));
                }
                format!("{bin} -e {} 2>&1", shell_quote(&sql))
            }
            DbEngine::Postgresql => {
                let mut sql = format!("DROP DATABASE IF EXISTS \"{name}\";");
                if let Some(u) = username.filter(|s| !s.trim().is_empty()) {
                    sql.push_str(&format!(" DROP ROLE IF EXISTS \"{u}\";"));
                }
                format!("su - postgres -c {} 2>&1", shell_quote(&format!("psql -v ON_ERROR_STOP=1 -c {}", shell_quote(&sql))))
            }
            DbEngine::Unknown => {
                return Err("Sunucuda veritabanı istemcisi bulunamadı.".to_string());
            }
        };

        let out = tokio::time::timeout(Duration::from_secs(15), transport.exec(&cmd))
            .await
            .map_err(|_| "Veritabanı silme zaman aşımına uğradı.".to_string())?
            .map_err(|e| e.to_string())?;
        let text = combine_output(&out.stdout, &out.stderr);
        let ok = out.exit_code == 0;
        Ok(WebActionResult {
            ok,
            message: if ok {
                format!("Veritabanı '{name}' silindi.")
            } else {
                format!("Veritabanı '{name}' silinemedi.")
            },
            output: if text.is_empty() { None } else { Some(text) },
            backup_path: None,
            generated_password: None,
        })
    }

    async fn backup_database(
        &self,
        transport: &dyn SshTransport,
        name: &str,
    ) -> Result<WebActionResult, String> {
        validate_db_identifier(name)?;
        let snap = self.read_snapshot(transport).await?;
        let ts = Utc::now().format("%Y%m%d-%H%M%S").to_string();
        let filename = format!("{name}-{ts}.sql.gz");
        let qname = shell_quote(name);
        let dump_cmd = match snap.db_engine {
            DbEngine::Mariadb => format!("mariadb-dump --single-transaction {qname}"),
            DbEngine::Mysql => format!("mysqldump --single-transaction {qname}"),
            DbEngine::Postgresql => format!("su - postgres -c {}", shell_quote(&format!("pg_dump {qname}"))),
            DbEngine::Unknown => {
                return Err("Sunucuda desteklenen bir veritabanı motoru bulunamadı.".to_string());
            }
        };
        let cmd = format!(
            "BACKUP_DIR=\"/var/backups/forgessh\"; \
if ! mkdir -p \"$BACKUP_DIR\" 2>/dev/null || [ ! -w \"$BACKUP_DIR\" ]; then \
  BACKUP_DIR=\"${{HOME:-/tmp}}/backups\"; \
  mkdir -p \"$BACKUP_DIR\"; \
fi; \
DEST=\"$BACKUP_DIR\"/{qfile}; \
{pipeline}",
            qfile = shell_quote(&filename),
            pipeline = gzip_backup_pipeline(&dump_cmd)
        );
        let out = tokio::time::timeout(DB_BACKUP_TIMEOUT, transport.exec(&cmd))
            .await
            .map_err(|_| "Veritabanı yedeği zaman aşımına uğradı.".to_string())?
            .map_err(|e| e.to_string())?;
        let backup_path = out
            .stdout
            .lines()
            .find_map(|l| l.trim().strip_prefix("__BACKUP_PATH__="))
            .map(str::to_string);
        let ok = out.exit_code == 0 && backup_path.is_some();
        let text = combine_output(&out.stdout, &out.stderr);
        Ok(WebActionResult {
            ok,
            message: if ok {
                format!("'{name}' veritabanı yedeklendi.")
            } else {
                format!("'{name}' veritabanı yedeklenemedi.")
            },
            output: if text.is_empty() { None } else { Some(text) },
            backup_path,
            generated_password: None,
        })
    }
}

#[async_trait]
impl WebSslManager for NativeLinuxProvider {
    async fn list_certs(&self, transport: &dyn SshTransport) -> Result<Vec<WebSslCertItem>, String> {
        Ok(self.read_snapshot(transport).await?.ssl_certs)
    }

    async fn renew_cert(
        &self,
        transport: &dyn SshTransport,
        domain: &str,
    ) -> Result<WebActionResult, String> {
        validate_domain(domain)?;
        let cmd = format!(
            "command -v certbot >/dev/null 2>&1 || {{ echo 'Certbot kurulu değil' >&2; exit 127; }}; \
certbot renew --cert-name {qdom} --non-interactive 2>&1",
            qdom = shell_quote(domain)
        );
        let out = tokio::time::timeout(Duration::from_secs(60), transport.exec(&cmd))
            .await
            .map_err(|_| "SSL sertifika yenileme zaman aşımına uğradı.".to_string())?
            .map_err(|e| e.to_string())?;
        let text = combine_output(&out.stdout, &out.stderr);
        let ok = out.exit_code == 0;
        Ok(WebActionResult {
            ok,
            message: if ok {
                format!("'{domain}' sertifikası yenilendi.")
            } else {
                format!("'{domain}' sertifikası yenilenemedi.")
            },
            output: if text.is_empty() { None } else { Some(text) },
            backup_path: None,
            generated_password: None,
        })
    }
}

#[async_trait]
impl WebFtpManager for NativeLinuxProvider {
    async fn list_ftp_accounts(
        &self,
        _transport: &dyn SshTransport,
    ) -> Result<Vec<WebFtpItem>, String> {
        Ok(Vec::new())
    }

    async fn create_ftp_account(
        &self,
        _transport: &dyn SshTransport,
        _username: &str,
        _password: Option<&str>,
        _path: Option<&str>,
    ) -> Result<WebActionResult, String> {
        Err("Standart Linux (Nginx) modunda FTP hesabı yönetimi desteklenmiyor; SFTP/Dosya Yöneticisi kullanın.".to_string())
    }

    async fn delete_ftp_account(
        &self,
        _transport: &dyn SshTransport,
        _name: &str,
    ) -> Result<WebActionResult, String> {
        Err("Standart Linux (Nginx) modunda FTP hesabı yönetimi desteklenmiyor.".to_string())
    }
}

#[async_trait]
impl WebPm2Manager for NativeLinuxProvider {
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
impl WebStackProvider for NativeLinuxProvider {
    fn provider_kind(&self) -> WebProviderKind {
        WebProviderKind::NativeLinux
    }

    fn provider_label(&self) -> &'static str {
        "Doğal Linux (Nginx / DB / Certbot)"
    }

    fn capabilities(&self) -> WebCapabilities {
        WebCapabilities::default()
    }

    async fn inspect_overview(
        &self,
        transport: &dyn SshTransport,
    ) -> Result<WebStackOverview, String> {
        let snap = self.read_snapshot(transport).await?;
        let pm2_apps = if snap.pm2_installed {
            list_pm2_apps(transport).await.unwrap_or_default()
        } else {
            Vec::new()
        };
        let has_db = snap.db_engine != DbEngine::Unknown;

        let mut notes = Vec::new();
        if snap.caddy_installed && !snap.nginx_installed {
            notes.push("Caddyfile siteleri salt-okunur olarak listelenir.".to_string());
        }
        if !snap.nginx_installed && !snap.caddy_installed {
            notes.push("Nginx veya Caddy bulunamadı. Paket Kataloğu üzerinden kurabilirsiniz.".to_string());
        }

        let caps = WebCapabilities {
            can_create_site: snap.nginx_installed,
            can_toggle_site: snap.nginx_installed,
            can_delete_site: snap.nginx_installed,
            can_read_site_config: snap.nginx_installed || snap.caddy_installed,
            can_create_db: has_db,
            can_delete_db: has_db,
            can_backup_db: has_db,
            can_renew_ssl: snap.certbot_installed,
            can_manage_ftp: false,
            can_manage_pm2: snap.pm2_installed,
        };

        Ok(WebStackOverview {
            provider: WebProviderKind::NativeLinux,
            access_mode: WebAccessMode::SshNative,
            provider_label: "Doğal Linux (Nginx / DB / Certbot)".to_string(),
            aapanel: None,
            web_server: snap.web_server,
            db_engine: snap.db_engine,
            pm2_installed: snap.pm2_installed,
            sites: snap.sites,
            databases: snap.databases,
            ssl_certs: snap.ssl_certs,
            ftp_accounts: Vec::new(),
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
    fn nginx_vhost_parser_and_generator_round_trip() {
        let php_conf = render_nginx_vhost(
            "blog.ornek.com",
            80,
            WebSiteType::Php,
            "/var/www/blog",
            None,
            Some("8.2"),
        );
        let parsed = parse_nginx_vhost_block(
            "blog.ornek.com",
            &php_conf,
            true,
            WebProviderKind::NativeLinux,
        );
        assert_eq!(parsed.domain.as_deref(), Some("blog.ornek.com"));
        assert_eq!(parsed.port, Some(80));
        assert_eq!(parsed.site_type, WebSiteType::Php);
        assert_eq!(parsed.root_path.as_deref(), Some("/var/www/blog"));
        assert_eq!(parsed.php_version.as_deref(), Some("8.2"));
        assert!(parsed.enabled);

        let proxy_conf = render_nginx_vhost(
            "api.ornek.com",
            80,
            WebSiteType::Proxy,
            "/var/www/api",
            Some("http://127.0.0.1:3000"),
            None,
        );
        let parsed_proxy = parse_nginx_vhost_block(
            "api.ornek.com",
            &proxy_conf,
            false,
            WebProviderKind::NativeLinux,
        );
        assert_eq!(parsed_proxy.site_type, WebSiteType::Proxy);
        assert_eq!(
            parsed_proxy.proxy_target.as_deref(),
            Some("http://127.0.0.1:3000")
        );
        assert!(!parsed_proxy.enabled);
    }

    #[test]
    fn caddyfile_parser_extracts_read_only_sites() {
        let caddy = "app.ornek.com {\n    reverse_proxy 127.0.0.1:8080\n}\nhttp://local.test {\n    file_server\n}\n";
        let sites = parse_caddyfile_sites(caddy);
        assert_eq!(sites.len(), 2);
        assert_eq!(sites[0].id, "caddy:app.ornek.com");
        assert!(sites[0].ssl_enabled);
        assert_eq!(sites[1].port, Some(80));
        assert!(!sites[1].ssl_enabled);
    }
}
