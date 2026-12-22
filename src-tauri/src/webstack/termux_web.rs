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

use super::native_linux::parse_nginx_vhost_block;
use super::traits::{
    WebDatabaseManager, WebFtpManager, WebPm2Manager, WebSiteManager, WebSslManager,
    WebStackProvider,
};
use super::{
    combine_output, ensure_not_system_db, fetch_pm2_logs, generate_secure_password,
    gzip_backup_pipeline,
    list_pm2_apps, run_pm2_action, shell_quote, validate_db_identifier, validate_db_password, DB_BACKUP_TIMEOUT,
    validate_docroot, validate_port, validate_proxy_target, validate_site_name,
};

const TERMUX_WEB_PROBE_CMD: &str = r#"
PREFIX="${PREFIX:-/data/data/com.termux/files/usr}"
HOME_DIR="${HOME:-/data/data/com.termux/files/home}"
printf '__TERMUX_WEB_PROBE__\n'
printf 'HOME=%s\n' "$HOME_DIR"
if command -v nginx >/dev/null 2>&1; then printf 'NGINX=1\n'; else printf 'NGINX=0\n'; fi
DB_BIN=""
if command -v mariadb >/dev/null 2>&1; then
  printf 'DB_ENGINE=mariadb\n'
  DB_BIN=mariadb
elif command -v mysql >/dev/null 2>&1; then
  printf 'DB_ENGINE=mysql\n'
  DB_BIN=mysql
else
  printf 'DB_ENGINE=unknown\n'
fi
if command -v pm2 >/dev/null 2>&1; then printf 'PM2=1\n'; else printf 'PM2=0\n'; fi
if [ -d "$HOME_DIR/www/default" ]; then printf 'HAS_DEFAULT=1\n'; else printf 'HAS_DEFAULT=0\n'; fi
printf '__TERMUX_SITES__\n'
if [ -d "$HOME_DIR/sites" ]; then
  for f in "$HOME_DIR/sites"/*.conf "$HOME_DIR/sites"/*.conf.off; do
    [ -f "$f" ] || continue
    base="$(basename "$f")"
    printf '__SITE__=%s\n' "$base"
    head -n 80 "$f" 2>/dev/null || true
  done
fi
printf '__TERMUX_DBS__\n'
if [ -n "$DB_BIN" ]; then
  "$DB_BIN" -u root --batch --skip-column-names -e "SELECT s.SCHEMA_NAME, COALESCE(SUM(t.DATA_LENGTH + t.INDEX_LENGTH),0), COUNT(t.TABLE_NAME) FROM information_schema.SCHEMATA s LEFT JOIN information_schema.TABLES t ON s.SCHEMA_NAME=t.TABLE_SCHEMA WHERE s.SCHEMA_NAME NOT IN ('information_schema','performance_schema','mysql','sys') GROUP BY s.SCHEMA_NAME ORDER BY s.SCHEMA_NAME;" 2>/dev/null || true
fi
printf '__TERMUX_WEB_END__\n'
"#;

#[derive(Debug, Default)]
struct TermuxWebSnapshot {
    home_dir: String,
    nginx_installed: bool,
    db_engine: DbEngine,
    pm2_installed: bool,
    has_default_www: bool,
    sites: Vec<WebSiteItem>,
    databases: Vec<WebDatabaseItem>,
}

/// Termux-panel uyumlu `$HOME/sites/<name>.conf` bloğu üretir (sudo yok, 1024+ port).
pub(crate) fn render_termux_site_conf(
    port: u16,
    site_type: WebSiteType,
    root_path: &str,
    proxy_target: Option<&str>,
) -> String {
    match site_type {
        WebSiteType::Static => format!(
            "server {{\n    listen {port};\n    server_name _;\n    root {root_path};\n    index index.html index.htm;\n\n    location / {{\n        try_files $uri $uri/ =404;\n    }}\n}}\n"
        ),
        WebSiteType::Php => format!(
            "server {{\n    listen {port};\n    server_name _;\n    root {root_path};\n    index index.php index.html;\n\n    include php.inc;\n\n    location / {{\n        try_files $uri $uri/ /index.php?$query_string;\n    }}\n}}\n"
        ),
        WebSiteType::Proxy => {
            let target = proxy_target.unwrap_or("http://127.0.0.1:3000");
            format!(
                "server {{\n    listen {port};\n    server_name _;\n\n    location / {{\n        proxy_pass {target};\n        proxy_set_header Host $host;\n        proxy_set_header X-Real-IP $remote_addr;\n        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;\n    }}\n}}\n"
            )
        }
    }
}

fn parse_termux_web_snapshot(raw: &str) -> TermuxWebSnapshot {
    let mut snap = TermuxWebSnapshot {
        home_dir: "/data/data/com.termux/files/home".to_string(),
        ..Default::default()
    };
    let mut section = "meta";
    let mut current_site: Option<(String, bool, String)> = None;

    let flush_site = |snap: &mut TermuxWebSnapshot, slot: &mut Option<(String, bool, String)>| {
        if let Some((name, enabled, body)) = slot.take() {
            snap.sites.push(parse_nginx_vhost_block(
                &name,
                &body,
                enabled,
                WebProviderKind::Termux,
            ));
        }
    };

    for line in raw.lines() {
        let trimmed = line.trim();
        match trimmed {
            "__TERMUX_WEB_PROBE__" => {
                section = "meta";
                continue;
            }
            "__TERMUX_SITES__" => {
                section = "sites";
                continue;
            }
            "__TERMUX_DBS__" => {
                flush_site(&mut snap, &mut current_site);
                section = "dbs";
                continue;
            }
            "__TERMUX_WEB_END__" => {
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
                        "HOME" if !v.trim().is_empty() => snap.home_dir = v.trim().to_string(),
                        "NGINX" => snap.nginx_installed = v.trim() == "1",
                        "DB_ENGINE" => {
                            snap.db_engine = match v.trim() {
                                "mariadb" => DbEngine::Mariadb,
                                "mysql" => DbEngine::Mysql,
                                _ => DbEngine::Unknown,
                            };
                        }
                        "PM2" => snap.pm2_installed = v.trim() == "1",
                        "HAS_DEFAULT" => snap.has_default_www = v.trim() == "1",
                        _ => {}
                    }
                }
            }
            "sites" => {
                if let Some(filename) = trimmed.strip_prefix("__SITE__=") {
                    flush_site(&mut snap, &mut current_site);
                    let f = filename.trim();
                    let (name, enabled) = if let Some(base) = f.strip_suffix(".conf.off") {
                        (base.to_string(), false)
                    } else if let Some(base) = f.strip_suffix(".conf") {
                        (base.to_string(), true)
                    } else {
                        (f.to_string(), true)
                    };
                    current_site = Some((name, enabled, String::new()));
                } else if let Some((_, _, ref mut body)) = current_site {
                    body.push_str(line);
                    body.push('\n');
                }
            }
            "dbs" => {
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
                        source: WebProviderKind::Termux,
                    });
                }
            }
            _ => {}
        }
    }
    flush_site(&mut snap, &mut current_site);

    if snap.has_default_www && !snap.sites.iter().any(|s| s.port == Some(8080)) {
        snap.sites.push(WebSiteItem {
            id: "default".to_string(),
            name: "default".to_string(),
            domain: Some("localhost".to_string()),
            port: Some(8080),
            site_type: WebSiteType::Php,
            root_path: Some(format!("{}/www/default", snap.home_dir)),
            proxy_target: None,
            enabled: true,
            php_version: None,
            ssl_enabled: false,
            ssl_days_left: None,
            source: WebProviderKind::Termux,
        });
    }

    snap
}

/// Termux (`termux-panel` uyumlu) web yığını sağlayıcısı — hiçbir komutta `sudo` kullanılmaz.
pub struct TermuxWebProvider;

impl TermuxWebProvider {
    async fn read_snapshot(
        &self,
        transport: &dyn SshTransport,
    ) -> Result<TermuxWebSnapshot, String> {
        let out = tokio::time::timeout(
            Duration::from_secs(15),
            transport.exec(TERMUX_WEB_PROBE_CMD),
        )
        .await
        .map_err(|_| "Termux web yığını keşfi zaman aşımına uğradı.".to_string())?
        .map_err(|e| e.to_string())?;
        Ok(parse_termux_web_snapshot(&out.stdout))
    }
}

#[async_trait]
impl WebSiteManager for TermuxWebProvider {
    async fn list_sites(&self, transport: &dyn SshTransport) -> Result<Vec<WebSiteItem>, String> {
        Ok(self.read_snapshot(transport).await?.sites)
    }

    async fn create_site(
        &self,
        transport: &dyn SshTransport,
        input: &WebSiteCreateInput,
    ) -> Result<WebActionResult, String> {
        validate_site_name(&input.name)?;
        let port = input
            .port
            .ok_or_else(|| "Termux sitesi için 1024-65535 arasında bir port belirtilmelidir.".to_string())?;
        validate_port(port, true)?;
        if let Some(ref target) = input.proxy_target {
            if !target.trim().is_empty() {
                validate_proxy_target(target)?;
            }
        }
        let custom_root = match input.root_path.as_deref() {
            Some(p) if !p.trim().is_empty() => Some(validate_docroot(p)?),
            _ => None,
        };
        let root_expr = match custom_root {
            Some(ref r) => r.clone(),
            None => format!("/data/data/com.termux/files/home/www/{}", input.name),
        };
        let conf = render_termux_site_conf(
            port,
            input.site_type,
            &root_expr,
            input.proxy_target.as_deref(),
        );
        let b64 = BASE64.encode(conf.as_bytes());
        let qname = shell_quote(&input.name);
        let qroot = shell_quote(&root_expr);
        let mkdir_part = if input.site_type == WebSiteType::Proxy {
            String::new()
        } else {
            format!("mkdir -p {qroot} && ")
        };

        let cmd = format!(
            "PREFIX=\"${{PREFIX:-/data/data/com.termux/files/usr}}\"; \
HOME_DIR=\"${{HOME:-/data/data/com.termux/files/home}}\"; \
mkdir -p \"$HOME_DIR/sites\"; \
CONF=\"$HOME_DIR/sites\"/{qname}.conf; \
if [ -e \"$CONF\" ] || [ -e \"$CONF.off\" ]; then echo 'Bu isimde bir Termux sitesi zaten mevcut.' >&2; exit 1; fi; \
{mkdir_part}printf '%s' {qb64} | base64 -d > \"$CONF\"; \
if nginx -p \"$HOME_DIR/.nginx\" -t 2>&1; then \
  SVDIR=\"$PREFIX/var/service\" sv hup nginx 2>&1 || true; \
else \
  rm -f \"$CONF\"; \
  echo '__ROLLBACK__'; \
  exit 1; \
fi",
            qb64 = shell_quote(&b64)
        );
        let out = tokio::time::timeout(Duration::from_secs(18), transport.exec(&cmd))
            .await
            .map_err(|_| "Termux site oluşturma zaman aşımına uğradı.".to_string())?
            .map_err(|e| e.to_string())?;
        let text = combine_output(&out.stdout, &out.stderr);
        let ok = out.exit_code == 0;
        let message = if ok {
            format!("Termux sitesi '{}' ({port}) oluşturuldu.", input.name)
        } else if out.stdout.contains("__ROLLBACK__") {
            "Nginx testi başarısız olduğu için Termux site dosyası geri alındı.".to_string()
        } else {
            format!("Termux sitesi '{}' oluşturulamadı.", input.name)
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
        validate_site_name(id)?;
        let qname = shell_quote(id);
        let cmd = if enabled {
            format!(
                "PREFIX=\"${{PREFIX:-/data/data/com.termux/files/usr}}\"; HOME_DIR=\"${{HOME:-/data/data/com.termux/files/home}}\"; \
ON=\"$HOME_DIR/sites\"/{qname}.conf; OFF=\"$HOME_DIR/sites\"/{qname}.conf.off; \
[ -f \"$OFF\" ] || {{ echo 'Kapalı site dosyası bulunamadı.' >&2; exit 1; }}; \
mv \"$OFF\" \"$ON\"; \
if nginx -p \"$HOME_DIR/.nginx\" -t 2>&1; then SVDIR=\"$PREFIX/var/service\" sv hup nginx 2>&1 || true; else mv \"$ON\" \"$OFF\"; echo '__ROLLBACK__'; exit 1; fi"
            )
        } else {
            format!(
                "PREFIX=\"${{PREFIX:-/data/data/com.termux/files/usr}}\"; HOME_DIR=\"${{HOME:-/data/data/com.termux/files/home}}\"; \
ON=\"$HOME_DIR/sites\"/{qname}.conf; OFF=\"$HOME_DIR/sites\"/{qname}.conf.off; \
[ -f \"$ON\" ] || {{ echo 'Etkin site dosyası bulunamadı.' >&2; exit 1; }}; \
mv \"$ON\" \"$OFF\"; \
if nginx -p \"$HOME_DIR/.nginx\" -t 2>&1; then SVDIR=\"$PREFIX/var/service\" sv hup nginx 2>&1 || true; else mv \"$OFF\" \"$ON\"; echo '__ROLLBACK__'; exit 1; fi"
            )
        };
        let out = tokio::time::timeout(Duration::from_secs(15), transport.exec(&cmd))
            .await
            .map_err(|_| "Termux site durumu değiştirilirken zaman aşımı.".to_string())?
            .map_err(|e| e.to_string())?;
        let text = combine_output(&out.stdout, &out.stderr);
        let ok = out.exit_code == 0;
        let message = if ok {
            if enabled {
                format!("Termux sitesi '{id}' açıldı.")
            } else {
                format!("Termux sitesi '{id}' kapatıldı.")
            }
        } else if out.stdout.contains("__ROLLBACK__") {
            "Nginx testi başarısız olduğu için değişiklik geri alındı.".to_string()
        } else {
            format!("Termux sitesi '{id}' güncellenemedi.")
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
        validate_site_name(id)?;
        let root_to_delete = if delete_files {
            let snap = self.read_snapshot(transport).await?;
            match snap
                .sites
                .iter()
                .find(|s| s.id == id)
                .and_then(|s| s.root_path.clone())
            {
                Some(r) => Some(validate_docroot(&r)?),
                None => None,
            }
        } else {
            None
        };
        let qname = shell_quote(id);
        let rm_files = match root_to_delete {
            Some(ref r) => format!(" && rm -rf {}", shell_quote(r)),
            None => String::new(),
        };
        let cmd = format!(
            "PREFIX=\"${{PREFIX:-/data/data/com.termux/files/usr}}\"; HOME_DIR=\"${{HOME:-/data/data/com.termux/files/home}}\"; \
rm -f \"$HOME_DIR/sites\"/{qname}.conf \"$HOME_DIR/sites\"/{qname}.conf.off{rm_files} && \
nginx -p \"$HOME_DIR/.nginx\" -t 2>&1 && (SVDIR=\"$PREFIX/var/service\" sv hup nginx 2>&1 || true)"
        );
        let out = tokio::time::timeout(Duration::from_secs(15), transport.exec(&cmd))
            .await
            .map_err(|_| "Termux site silme zaman aşımına uğradı.".to_string())?
            .map_err(|e| e.to_string())?;
        let text = combine_output(&out.stdout, &out.stderr);
        let ok = out.exit_code == 0;
        Ok(WebActionResult {
            ok,
            message: if ok {
                format!("Termux sitesi '{id}' silindi.")
            } else {
                format!("Termux sitesi '{id}' silinemedi.")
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
        validate_site_name(id)?;
        let qname = shell_quote(id);
        let cmd = format!(
            "HOME_DIR=\"${{HOME:-/data/data/com.termux/files/home}}\"; \
for p in \"$HOME_DIR/sites\"/{qname}.conf \"$HOME_DIR/sites\"/{qname}.conf.off; do \
  if [ -f \"$p\" ]; then printf '__CFG_PATH__=%s\\n' \"$p\"; cat \"$p\"; exit 0; fi; \
done; echo '__CFG_MISSING__'"
        );
        let out = tokio::time::timeout(Duration::from_secs(10), transport.exec(&cmd))
            .await
            .map_err(|_| "Termux site yapılandırması okunurken zaman aşımı.".to_string())?
            .map_err(|e| e.to_string())?;
        if out.stdout.contains("__CFG_MISSING__") {
            return Ok(WebSiteConfigResult {
                ok: false,
                path: format!("~/sites/{id}.conf"),
                content: "Termux site yapılandırma dosyası bulunamadı.".to_string(),
            });
        }
        let mut path = format!("~/sites/{id}.conf");
        let mut lines_buf = Vec::new();
        for line in out.stdout.lines() {
            if let Some(p) = line.strip_prefix("__CFG_PATH__=") {
                path = p.trim().to_string();
                continue;
            }
            lines_buf.push(line);
        }
        Ok(WebSiteConfigResult {
            ok: true,
            path,
            content: lines_buf.join("\n"),
        })
    }
}

#[async_trait]
impl WebDatabaseManager for TermuxWebProvider {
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
        let sql = format!(
            "CREATE DATABASE `{db}` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci; CREATE USER IF NOT EXISTS '{user}'@'localhost' IDENTIFIED BY '{pw}'; GRANT ALL PRIVILEGES ON `{db}`.* TO '{user}'@'localhost'; FLUSH PRIVILEGES;",
            db = input.name,
            user = username,
            pw = password
        );
        let cmd = format!(
            "DB_BIN=$(command -v mariadb || command -v mysql || true); \
[ -n \"$DB_BIN\" ] || {{ echo 'MariaDB/MySQL kurulu değil' >&2; exit 127; }}; \
\"$DB_BIN\" -u root -e {qsql} 2>&1",
            qsql = shell_quote(&sql)
        );
        let out = tokio::time::timeout(Duration::from_secs(18), transport.exec(&cmd))
            .await
            .map_err(|_| "Termux veritabanı oluşturma zaman aşımına uğradı.".to_string())?
            .map_err(|e| e.to_string())?;
        let text = combine_output(&out.stdout, &out.stderr);
        let ok = out.exit_code == 0;
        Ok(WebActionResult {
            ok,
            message: if ok {
                format!("Termux MariaDB veritabanı '{}' oluşturuldu.", input.name)
            } else {
                format!("Termux MariaDB veritabanı '{}' oluşturulamadı.", input.name)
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
        let mut sql = format!("DROP DATABASE IF EXISTS `{name}`;");
        if let Some(u) = username.filter(|s| !s.trim().is_empty()) {
            sql.push_str(&format!(" DROP USER IF EXISTS '{u}'@'localhost';"));
        }
        let cmd = format!(
            "DB_BIN=$(command -v mariadb || command -v mysql || true); \
[ -n \"$DB_BIN\" ] || {{ echo 'MariaDB/MySQL kurulu değil' >&2; exit 127; }}; \
\"$DB_BIN\" -u root -e {qsql} 2>&1",
            qsql = shell_quote(&sql)
        );
        let out = tokio::time::timeout(Duration::from_secs(15), transport.exec(&cmd))
            .await
            .map_err(|_| "Termux veritabanı silme zaman aşımına uğradı.".to_string())?
            .map_err(|e| e.to_string())?;
        let text = combine_output(&out.stdout, &out.stderr);
        let ok = out.exit_code == 0;
        Ok(WebActionResult {
            ok,
            message: if ok {
                format!("Termux veritabanı '{name}' silindi.")
            } else {
                format!("Termux veritabanı '{name}' silinemedi.")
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
        let ts = Utc::now().format("%Y%m%d-%H%M%S").to_string();
        let file = format!("{name}-{ts}.sql.gz");
        let cmd = format!(
            "HOME_DIR=\"${{HOME:-/data/data/com.termux/files/home}}\"; \
mkdir -p \"$HOME_DIR/backups\"; \
DUMP_BIN=$(command -v mariadb-dump || command -v mysqldump || true); \
[ -n \"$DUMP_BIN\" ] || {{ echo 'mariadb-dump/mysqldump kurulu değil' >&2; exit 127; }}; \
DEST=\"$HOME_DIR/backups\"/{qfile}; \
{pipeline}",
            qfile = shell_quote(&file),
            pipeline = gzip_backup_pipeline(&format!(
                "\"$DUMP_BIN\" -u root --single-transaction {}",
                shell_quote(name)
            ))
        );
        let out = tokio::time::timeout(DB_BACKUP_TIMEOUT, transport.exec(&cmd))
            .await
            .map_err(|_| "Termux veritabanı yedeği zaman aşımına uğradı.".to_string())?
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
                format!("Termux '{name}' veritabanı yedeklendi.")
            } else {
                format!("Termux '{name}' veritabanı yedeklenemedi.")
            },
            output: if text.is_empty() { None } else { Some(text) },
            backup_path,
            generated_password: None,
        })
    }
}

#[async_trait]
impl WebSslManager for TermuxWebProvider {
    async fn list_certs(
        &self,
        _transport: &dyn SshTransport,
    ) -> Result<Vec<WebSslCertItem>, String> {
        Ok(Vec::new())
    }

    async fn renew_cert(
        &self,
        _transport: &dyn SshTransport,
        _domain: &str,
    ) -> Result<WebActionResult, String> {
        Err("Termux yerel sunucusunda Certbot/SSL yenileme desteklenmiyor.".to_string())
    }
}

#[async_trait]
impl WebFtpManager for TermuxWebProvider {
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
        Err("Termux ortamında FTP hesabı yönetimi desteklenmiyor.".to_string())
    }

    async fn delete_ftp_account(
        &self,
        _transport: &dyn SshTransport,
        _name: &str,
    ) -> Result<WebActionResult, String> {
        Err("Termux ortamında FTP hesabı yönetimi desteklenmiyor.".to_string())
    }
}

#[async_trait]
impl WebPm2Manager for TermuxWebProvider {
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
        fetch_pm2_logs(transport, name, lines, true).await
    }
}

#[async_trait]
impl WebStackProvider for TermuxWebProvider {
    fn provider_kind(&self) -> WebProviderKind {
        WebProviderKind::Termux
    }

    fn provider_label(&self) -> &'static str {
        "Termux Web Panel ($HOME/sites · MariaDB · PM2)"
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

        let caps = WebCapabilities {
            can_create_site: snap.nginx_installed,
            can_toggle_site: snap.nginx_installed,
            can_delete_site: snap.nginx_installed,
            can_read_site_config: snap.nginx_installed,
            can_create_db: has_db,
            can_delete_db: has_db,
            can_backup_db: has_db,
            can_renew_ssl: false,
            can_manage_ftp: false,
            can_manage_pm2: snap.pm2_installed,
        };

        Ok(WebStackOverview {
            provider: WebProviderKind::Termux,
            access_mode: WebAccessMode::SshNative,
            provider_label: "Termux Web Panel ($HOME/sites · MariaDB · PM2)".to_string(),
            aapanel: None,
            web_server: if snap.nginx_installed {
                Some("nginx".to_string())
            } else {
                None
            },
            db_engine: snap.db_engine,
            pm2_installed: snap.pm2_installed,
            sites: snap.sites,
            databases: snap.databases,
            ssl_certs: Vec::new(),
            ftp_accounts: Vec::new(),
            pm2_apps,
            capabilities: caps,
            notes: vec![
                "Termux siteleri 1024-65535 arası ayrılmamış portlarda çalışır (8022, 8080, 8090 ve 7681 ayrılmıştır)."
                    .to_string(),
            ],
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn termux_site_conf_generation_and_snapshot_parsing_work() {
        let conf = render_termux_site_conf(
            8120,
            WebSiteType::Php,
            "/data/data/com.termux/files/home/www/demo",
            None,
        );
        assert!(conf.contains("listen 8120;"));
        assert!(conf.contains("include php.inc;"));
        assert!(!conf.contains("sudo"));

        let raw = format!(
            concat!(
                "__TERMUX_WEB_PROBE__\n",
                "HOME=/data/data/com.termux/files/home\n",
                "NGINX=1\n",
                "DB_ENGINE=mariadb\n",
                "PM2=1\n",
                "HAS_DEFAULT=1\n",
                "__TERMUX_SITES__\n",
                "__SITE__=demo.conf\n",
                "{conf}",
                "__SITE__=old.conf.off\n",
                "server {{\n    listen 8130;\n    root /data/data/com.termux/files/home/www/old;\n}}\n",
                "__TERMUX_DBS__\n",
                "panel_db\t524288\t6\n",
                "__TERMUX_WEB_END__\n"
            ),
            conf = conf
        );
        let snap = parse_termux_web_snapshot(&raw);
        assert!(snap.nginx_installed);
        assert_eq!(snap.db_engine, DbEngine::Mariadb);
        assert!(snap.pm2_installed);
        assert_eq!(snap.sites.len(), 3);
        assert!(snap.sites.iter().any(|s| s.name == "demo" && s.enabled && s.port == Some(8120)));
        assert!(snap.sites.iter().any(|s| s.name == "old" && !s.enabled && s.port == Some(8130)));
        assert!(snap.sites.iter().any(|s| s.name == "default" && s.port == Some(8080)));
        assert_eq!(snap.databases.len(), 1);
        assert_eq!(snap.databases[0].name, "panel_db");
        assert_eq!(snap.databases[0].size_bytes, Some(524288));
        assert_eq!(snap.databases[0].table_count, Some(6));
    }
}
