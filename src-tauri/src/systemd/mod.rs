use chrono::Utc;

use crate::models::{SystemdOverview, SystemdService};
use crate::ssh::transport::{SshError, SshTransport};

/// Termux/Android ortamında systemd modülünün desteklenmediğini bildiren standart hata metni.
pub fn termux_unsupported_error() -> String {
    "Systemd servis yönetimi Termux/Android sunucularda desteklenmez. Termux Servisler (runit / sv) ekranını kullanın."
        .to_string()
}

/// Systemd birim adının yalnızca güvenli `[a-zA-Z0-9@_.:-]+` karakterlerinden oluştuğunu doğrular.
pub fn validate_unit_name(unit: &str) -> Result<(), String> {
    if unit.is_empty()
        || !unit
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'@' | b'_' | b'.' | b':' | b'-'))
    {
        return Err(format!("Geçersiz systemd birim adı: '{unit}'"));
    }
    Ok(())
}

/// `systemctl list-units --type=service --all --no-pager --no-legend --plain` çıktısını ayrıştırır.
pub fn parse_systemd_units(raw: &str) -> Vec<SystemdService> {
    let mut services = Vec::new();

    for line in raw.lines() {
        let cleaned = line
            .trim()
            .trim_start_matches('●')
            .trim_start_matches('*')
            .trim();
        if cleaned.is_empty() {
            continue;
        }

        let mut parts = cleaned.split_whitespace();
        let Some(unit) = parts.next() else {
            continue;
        };
        let Some(load_state) = parts.next() else {
            continue;
        };
        let Some(active_state) = parts.next() else {
            continue;
        };
        let Some(sub_state) = parts.next() else {
            continue;
        };
        let description = parts.collect::<Vec<_>>().join(" ");

        services.push(SystemdService {
            unit: unit.to_string(),
            load_state: load_state.to_string(),
            active_state: active_state.to_string(),
            sub_state: sub_state.to_string(),
            description,
        });
    }

    services
}

/// Sunucudaki tüm systemd servislerini okur.
pub async fn fetch_systemd_overview(
    transport: &dyn SshTransport,
    server_id: &str,
) -> Result<SystemdOverview, SshError> {
    let out = transport
        .exec("systemctl list-units --type=service --all --no-pager --no-legend --plain")
        .await?;

    if out.exit_code != 0 && out.stdout.trim().is_empty() {
        let msg = if out.stderr.trim().is_empty() {
            format!("systemctl list-units çıkış kodu: {}", out.exit_code)
        } else {
            out.stderr.trim().to_string()
        };
        return Err(SshError::CommandFailed(msg));
    }

    Ok(SystemdOverview {
        server_id: server_id.to_string(),
        services: parse_systemd_units(&out.stdout),
        fetched_at_iso: Utc::now().to_rfc3339(),
    })
}

fn is_permission_error(stdout: &str, stderr: &str) -> bool {
    let combined = format!("{stdout}\n{stderr}").to_lowercase();
    combined.contains("access denied")
        || combined.contains("permission denied")
        || combined.contains("authentication")
        || combined.contains("not permitted")
        || combined.contains("authorized")
        || combined.contains("polkit")
}

fn format_exec_error(stdout: &str, stderr: &str, exit_code: i32) -> String {
    let err = stderr.trim();
    if !err.is_empty() {
        return err.to_string();
    }
    let out = stdout.trim();
    if !out.is_empty() {
        return out.to_string();
    }
    format!("Komut başarısız oldu (çıkış kodu: {exit_code})")
}

/// Systemd birimi üzerinde `start`, `stop`, `restart` veya `reload` aksiyonunu çalıştırır.
pub async fn run_systemd_action(
    transport: &dyn SshTransport,
    unit: &str,
    action: &str,
) -> Result<String, String> {
    validate_unit_name(unit)?;
    if !matches!(action, "start" | "stop" | "restart" | "reload") {
        return Err(format!("Geçersiz systemd aksiyonu: '{action}'"));
    }

    let cmd = format!("systemctl {action} {unit}");
    let out = transport.exec(&cmd).await.map_err(|e| e.to_string())?;
    if out.exit_code == 0 {
        let msg = out.stdout.trim();
        return Ok(if msg.is_empty() {
            format!("{unit} için '{action}' işlemi tamamlandı.")
        } else {
            msg.to_string()
        });
    }

    if is_permission_error(&out.stdout, &out.stderr) {
        let sudo_cmd = format!("sudo -n systemctl {action} {unit}");
        let sudo_out = transport.exec(&sudo_cmd).await.map_err(|e| e.to_string())?;
        if sudo_out.exit_code == 0 {
            let msg = sudo_out.stdout.trim();
            return Ok(if msg.is_empty() {
                format!("{unit} için '{action}' işlemi (sudo) tamamlandı.")
            } else {
                msg.to_string()
            });
        }
        return Err(format_exec_error(
            &sudo_out.stdout,
            &sudo_out.stderr,
            sudo_out.exit_code,
        ));
    }

    Err(format_exec_error(&out.stdout, &out.stderr, out.exit_code))
}

/// Belirtilen systemd biriminin son journald loglarını getirir.
pub async fn fetch_systemd_logs(
    transport: &dyn SshTransport,
    unit: &str,
    lines: u32,
) -> Result<String, String> {
    validate_unit_name(unit)?;
    let clamped = lines.clamp(10, 500);
    let cmd = format!("journalctl -u {unit} -n {clamped} --no-pager 2>&1");
    let out = transport.exec(&cmd).await.map_err(|e| e.to_string())?;
    if out.exit_code != 0 && out.stdout.trim().is_empty() {
        return Err(format_exec_error(&out.stdout, &out.stderr, out.exit_code));
    }
    Ok(out.stdout)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn validate_unit_name_accepts_valid_and_rejects_injection() {
        assert!(validate_unit_name("nginx.service").is_ok());
        assert!(validate_unit_name("postgresql@16-main.service").is_ok());
        assert!(validate_unit_name("user:1000_app.service").is_ok());

        assert!(validate_unit_name("").is_err());
        assert!(validate_unit_name("nginx.service; rm -rf /").is_err());
        assert!(validate_unit_name("nginx.service && whoami").is_err());
        assert!(validate_unit_name("$(id)").is_err());
        assert!(validate_unit_name("nginx service").is_err());
        assert!(validate_unit_name("../etc/passwd").is_err());
    }

    #[test]
    fn parse_systemd_units_strips_markers_and_keeps_full_description() {
        let raw = "\
  nginx.service                loaded active   running A high performance web server and a reverse proxy server
● fail2ban.service             loaded failed   failed  Fail2Ban Service
* postgresql@16-main.service   loaded active   exited  PostgreSQL Cluster 16-main

  short-line
";
        let parsed = parse_systemd_units(raw);
        assert_eq!(parsed.len(), 3);

        assert_eq!(parsed[0].unit, "nginx.service");
        assert_eq!(parsed[0].load_state, "loaded");
        assert_eq!(parsed[0].active_state, "active");
        assert_eq!(parsed[0].sub_state, "running");
        assert_eq!(
            parsed[0].description,
            "A high performance web server and a reverse proxy server"
        );

        assert_eq!(parsed[1].unit, "fail2ban.service");
        assert_eq!(parsed[1].active_state, "failed");
        assert_eq!(parsed[1].sub_state, "failed");
        assert_eq!(parsed[1].description, "Fail2Ban Service");

        assert_eq!(parsed[2].unit, "postgresql@16-main.service");
        assert_eq!(parsed[2].sub_state, "exited");
        assert_eq!(parsed[2].description, "PostgreSQL Cluster 16-main");
    }
}
