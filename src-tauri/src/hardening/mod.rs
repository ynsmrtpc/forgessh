use crate::models::{HardeningConfig, ServerType};

/// Escape a string for safe inclusion inside single-quoted bash arguments.
fn escape_single_quotes(input: &str) -> String {
    input.replace('\'', "'\\''")
}

/// Build an idempotent bash command that sets or appends a key-value directive in `/etc/ssh/sshd_config`.
fn sshd_directive_cmd(key: &str, value: &str) -> String {
    format!(
        "sudo grep -qE '^[#[:space:]]*{key}[[:space:]]+' /etc/ssh/sshd_config && \
sudo sed -i -E 's/^[#[:space:]]*{key}[[:space:]]+.*/{key} {value}/' /etc/ssh/sshd_config || \
echo '{key} {value}' | sudo tee -a /etc/ssh/sshd_config >/dev/null"
    )
}

/// Termux/Android ortamında Linux Day-0 zırhlama adımlarını reddeden yardımcı.
pub fn generate_hardening_steps_for_type(
    config: &HardeningConfig,
    server_type: ServerType,
    is_termux: bool,
) -> Result<Vec<String>, String> {
    if server_type == ServerType::Termux || is_termux {
        return Err(
            "İlk Gün Zırhlama (PermitRootLogin, UFW, Fail2ban, unattended-upgrades, systemd) Termux/Android sunucularda desteklenmez. Termux için 'Kasa & Cihaz' kontrol listesini kullanın."
                .to_string(),
        );
    }
    Ok(generate_hardening_steps(config))
}

/// Generates idempotent Day-0 hardening bash commands for Ubuntu 22.04/24.04 and Debian 12.
pub fn generate_hardening_steps(config: &HardeningConfig) -> Vec<String> {
    let mut steps = Vec::new();

    if config.copy_ssh_key {
        if let Some(raw_key) = &config.public_key_content {
            let trimmed = raw_key.trim();
            if !trimmed.is_empty() {
                let escaped = escape_single_quotes(trimmed);
                steps.push(format!(
                    "mkdir -p ~/.ssh && chmod 700 ~/.ssh && touch ~/.ssh/authorized_keys && chmod 600 ~/.ssh/authorized_keys && \
(grep -qxF -- '{escaped}' ~/.ssh/authorized_keys || printf '%s\\n' '{escaped}' >> ~/.ssh/authorized_keys)"
                ));
            }
        }
    }

    let mut sshd_modified = false;

    if config.disable_root_login {
        steps.push(sshd_directive_cmd("PermitRootLogin", "no"));
        sshd_modified = true;
    }

    if config.disable_password_auth {
        steps.push(sshd_directive_cmd("PasswordAuthentication", "no"));
        sshd_modified = true;
    }

    if let Some(port) = config.custom_ssh_port {
        steps.push(sshd_directive_cmd("Port", &port.to_string()));
        sshd_modified = true;
    }

    if sshd_modified {
        steps.push(
            "sudo sshd -t && (sudo systemctl reload ssh || sudo systemctl reload sshd)".to_string(),
        );
    }

    if config.enable_ufw {
        steps.push(
            "command -v ufw >/dev/null 2>&1 || (sudo apt-get update -qq && sudo apt-get install -y ufw)"
                .to_string(),
        );
        steps.push("sudo ufw default deny incoming".to_string());
        steps.push("sudo ufw default allow outgoing".to_string());

        let ssh_port = config.custom_ssh_port.unwrap_or(22);
        let mut allowed_ports = Vec::new();
        allowed_ports.push(ssh_port);
        for &port in &config.ufw_allowed_ports {
            if port > 0 && !allowed_ports.contains(&port) {
                allowed_ports.push(port);
            }
        }

        for port in allowed_ports {
            steps.push(format!("sudo ufw allow {port}/tcp"));
        }

        steps.push("sudo ufw --force enable".to_string());
    }

    if config.enable_fail2ban {
        steps.push(
            "sudo apt-get update -qq && sudo DEBIAN_FRONTEND=noninteractive apt-get install -y fail2ban && sudo systemctl enable --now fail2ban"
                .to_string(),
        );
    }

    if config.enable_unattended_upgrades {
        steps.push(
            "sudo apt-get update -qq && sudo DEBIAN_FRONTEND=noninteractive apt-get install -y unattended-upgrades && sudo DEBIAN_FRONTEND=noninteractive dpkg-reconfigure -f noninteractive unattended-upgrades"
                .to_string(),
        );
    }

    steps
}

#[cfg(test)]
mod tests {
    use super::*;

    fn empty_config() -> HardeningConfig {
        HardeningConfig {
            copy_ssh_key: false,
            public_key_content: None,
            disable_root_login: false,
            disable_password_auth: false,
            custom_ssh_port: None,
            enable_ufw: false,
            ufw_allowed_ports: vec![],
            enable_fail2ban: false,
            enable_unattended_upgrades: false,
        }
    }

    #[test]
    fn empty_config_generates_no_steps() {
        let steps = generate_hardening_steps(&empty_config());
        assert!(steps.is_empty());
    }

    #[test]
    fn full_hardening_generates_expected_idempotent_commands() {
        let cfg = HardeningConfig {
            copy_ssh_key: true,
            public_key_content: Some("ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAITest user@host".to_string()),
            disable_root_login: true,
            disable_password_auth: true,
            custom_ssh_port: Some(2222),
            enable_ufw: true,
            ufw_allowed_ports: vec![80, 443, 2222],
            enable_fail2ban: true,
            enable_unattended_upgrades: true,
        };

        let steps = generate_hardening_steps(&cfg);
        let joined = steps.join("\n");

        assert!(joined.contains("authorized_keys"));
        assert!(joined.contains("chmod 600 ~/.ssh/authorized_keys"));
        assert!(joined.contains("grep -qxF"));
        assert!(joined.contains("PermitRootLogin no"));
        assert!(joined.contains("PasswordAuthentication no"));
        assert!(joined.contains("Port 2222"));
        assert!(joined.contains("sshd -t"));
        assert!(joined.contains("systemctl reload ssh || sudo systemctl reload sshd"));
        assert!(joined.contains("ufw default deny incoming"));
        assert!(joined.contains("ufw default allow outgoing"));
        assert!(joined.contains("ufw allow 2222/tcp"));
        assert!(joined.contains("ufw allow 80/tcp"));
        assert!(joined.contains("ufw allow 443/tcp"));
        assert_eq!(
            steps.iter().filter(|s| s.as_str() == "sudo ufw allow 2222/tcp").count(),
            1
        );
        assert!(joined.contains("ufw --force enable"));
        assert!(joined.contains("apt-get install -y fail2ban"));
        assert!(joined.contains("systemctl enable --now fail2ban"));
        assert!(joined.contains("apt-get install -y unattended-upgrades"));
        assert!(joined.contains("dpkg-reconfigure -f noninteractive unattended-upgrades"));
    }

    #[test]
    fn ufw_defaults_to_port_22_without_custom_ssh_port() {
        let mut cfg = empty_config();
        cfg.enable_ufw = true;
        cfg.ufw_allowed_ports = vec![443];

        let steps = generate_hardening_steps(&cfg);
        assert!(steps.contains(&"sudo ufw allow 22/tcp".to_string()));
        assert!(steps.contains(&"sudo ufw allow 443/tcp".to_string()));
    }

    #[test]
    fn termux_rejects_linux_hardening_steps() {
        let mut cfg = empty_config();
        cfg.disable_root_login = true;
        cfg.enable_ufw = true;
        cfg.enable_fail2ban = true;

        assert!(generate_hardening_steps_for_type(&cfg, ServerType::Termux, false).is_err());
        assert!(generate_hardening_steps_for_type(&cfg, ServerType::Auto, true).is_err());
        assert!(generate_hardening_steps_for_type(&cfg, ServerType::Linux, false).is_ok());
    }
}
