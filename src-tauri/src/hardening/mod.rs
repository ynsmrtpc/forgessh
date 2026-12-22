use crate::models::{HardeningConfig, ServerType};
use crate::ssh::transport::SshConnectionConfig;

/// Kuyrukta zırhlama öğesini tanımlayan sabit kimlik (arayüzle ortak).
pub const DAY0_RECIPE_ID: &str = "day0-hardening";

const ARM_GUARD_SCRIPT: &str = include_str!("arm-guard.sh");
const DROP_IN: &str = "/etc/ssh/sshd_config.d/00-forgessh.conf";

/// Yeni ayarlarla giriş doğrulandıktan sonra zamanlanmış geri almayı iptal eder.
/// Zamanlayıcı bu arada çalıştıysa yedek dizini silinmiştir ve komut başarısız olur.
pub const GUARD_CONFIRM_CMD: &str = "sudo sh -c 'd=/var/lib/forgessh/ssh-guard; systemctl stop forgessh-ssh-rollback.timer 2>/dev/null; systemctl is-active --quiet forgessh-ssh-rollback.service && exit 1; test -f \"$d/restore.sh\" && rm -rf \"$d\"'";

/// Koruma kurulduysa SSH ve UFW ayarlarını hemen eski haline döndürür; kurulmadıysa hiçbir şey yapmaz.
pub const GUARD_ROLLBACK_CMD: &str = "sudo sh -c 'd=/var/lib/forgessh/ssh-guard; [ -f \"$d/restore.sh\" ] || exit 0; systemctl stop forgessh-ssh-rollback.timer 2>/dev/null; sh \"$d/restore.sh\"'";

/// Sunucunun bu SSH oturumunu kabul ettiği gerçek port (NAT/port yönlendirmesinden etkilenmez).
const CURRENT_SSH_PORT: &str = "$(printf '%s' \"$SSH_CONNECTION\" | awk '{print $4}')";

/// Uygulamanın sunucuya nasıl bağlandığı; kendi erişimini kesecek ayarları engellemek için kullanılır.
#[derive(Debug, Clone, Copy)]
pub struct HardeningContext {
    pub is_root: bool,
    pub uses_key: bool,
}

impl HardeningContext {
    pub fn from_connection(config: &SshConnectionConfig) -> Self {
        Self {
            is_root: config.username.trim() == "root",
            uses_key: config
                .private_key_path
                .as_deref()
                .is_some_and(|p| !p.trim().is_empty()),
        }
    }
}

/// Escape a string for safe inclusion inside single-quoted bash arguments.
fn escape_single_quotes(input: &str) -> String {
    input.replace('\'', "'\\''")
}

/// ForgeSSH drop-in dosyasında tek bir yönergeyi günceller. sshd ilk okuduğu değeri kullandığı için
/// `00-` öneki, cloud-init gibi araçların yazdığı dosyalardan önce gelmeyi sağlar.
fn sshd_directive_cmd(key: &str, value: &str) -> String {
    format!(
        "sudo touch {DROP_IN} && sudo sed -i -E '/^{key}[[:space:]]/Id' {DROP_IN} && echo '{key} {value}' | sudo tee -a {DROP_IN} >/dev/null"
    )
}

/// Seçilen ayarların gerçekten etkin olduğunu `sshd -T` çıktısından denetleyen komutu üretir.
fn sshd_check_cmd(expected: &[String]) -> String {
    let checks: String = expected
        .iter()
        .map(|line| {
            format!(
                " && {{ printf '%s\\n' \"$cfg\" | grep -qixE '{line}' || {{ echo 'Etkin olmayan SSH ayarı: {line}' >&2; false; }}; }}"
            )
        })
        .collect();
    format!(
        "sudo mkdir -p /run/sshd && sudo sshd -t && cfg=$(sudo sshd -T -C user=root,host=localhost,addr=127.0.0.1,laddr=127.0.0.1,lport=22){checks}"
    )
}

/// Termux/Android ortamında Linux Day-0 zırhlama adımlarını reddeden yardımcı.
pub fn generate_hardening_steps_for_type(
    config: &HardeningConfig,
    ctx: HardeningContext,
    server_type: ServerType,
    is_termux: bool,
) -> Result<Vec<String>, String> {
    if server_type == ServerType::Termux || is_termux {
        return Err(
            "İlk Gün Zırhlama (PermitRootLogin, UFW, Fail2ban, unattended-upgrades, systemd) Termux/Android sunucularda desteklenmez. Termux için 'Kasa & Cihaz' kontrol listesini kullanın."
                .to_string(),
        );
    }
    generate_hardening_steps(config, ctx)
}

/// Generates idempotent Day-0 hardening bash commands for Ubuntu 22.04/24.04 and Debian 12.
pub fn generate_hardening_steps(
    config: &HardeningConfig,
    ctx: HardeningContext,
) -> Result<Vec<String>, String> {
    if config.disable_password_auth && !ctx.uses_key {
        return Err(
            "Bu sunucuya parolayla bağlanıyorsunuz; parola girişi kapatılırsa ForgeSSH bir daha bağlanamaz. Önce sunucu kaydını SSH anahtarı kullanacak şekilde düzenleyin."
                .to_string(),
        );
    }
    if config.disable_root_login && ctx.is_root && !ctx.uses_key {
        return Err(
            "Bu sunucuya root parolasıyla bağlanıyorsunuz; root girişi kısıtlanırsa ForgeSSH bir daha bağlanamaz. Önce sunucu kaydını SSH anahtarı kullanacak şekilde düzenleyin."
                .to_string(),
        );
    }
    if config.custom_ssh_port == Some(0) {
        return Err("Özel SSH portu 1 ile 65535 arasında olmalıdır.".to_string());
    }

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

    // Uzun süren paket kurulumları, geri alma süresini tüketmemesi için korumadan önce yapılır.
    let mut packages = Vec::new();
    if config.enable_ufw {
        packages.push("ufw");
    }
    if config.enable_fail2ban {
        packages.extend(["fail2ban", "python3-systemd"]);
    }
    if config.enable_unattended_upgrades {
        packages.push("unattended-upgrades");
    }
    if !packages.is_empty() {
        steps.push("sudo apt-get update -qq".to_string());
        steps.push(format!(
            "sudo DEBIAN_FRONTEND=noninteractive apt-get install -y {}",
            packages.join(" ")
        ));
    }

    if config.enable_unattended_upgrades {
        steps.push(
            "sudo DEBIAN_FRONTEND=noninteractive dpkg-reconfigure -f noninteractive unattended-upgrades"
                .to_string(),
        );
    }

    if config.enable_fail2ban {
        let extra_port = config
            .custom_ssh_port
            .map(|p| format!(",{p}"))
            .unwrap_or_default();
        steps.push(format!(
            "printf '[sshd]\\nenabled = true\\nbackend = systemd\\nport = %s{extra_port}\\n' \"{CURRENT_SSH_PORT}\" | sudo tee /etc/fail2ban/jail.d/forgessh.local >/dev/null"
        ));
        steps.push(
            "sudo systemctl enable fail2ban && sudo systemctl restart fail2ban".to_string(),
        );
    }

    let mut expected = Vec::new();
    let mut sshd_steps = Vec::new();

    if config.disable_root_login {
        // Root ile bağlanılıyorsa "no" uygulamanın kendi erişimini keser; anahtarla giriş açık bırakılır.
        if ctx.is_root {
            sshd_steps.push(sshd_directive_cmd("PermitRootLogin", "prohibit-password"));
            expected.push("permitrootlogin (prohibit|without)-password".to_string());
        } else {
            sshd_steps.push(sshd_directive_cmd("PermitRootLogin", "no"));
            expected.push("permitrootlogin no".to_string());
        }
    }

    if config.disable_password_auth {
        sshd_steps.push(sshd_directive_cmd("PasswordAuthentication", "no"));
        sshd_steps.push(sshd_directive_cmd("KbdInteractiveAuthentication", "no"));
        expected.push("passwordauthentication no".to_string());
        expected.push("kbdinteractiveauthentication no".to_string());
    }

    if let Some(port) = config.custom_ssh_port {
        // Port yönergeleri birikir; eski port dinlemede kalmasın diye diğerleri yorum satırı yapılır.
        sshd_steps.push(
            "sudo find /etc/ssh/sshd_config /etc/ssh/sshd_config.d -type f -exec sed -i -E 's/^([[:space:]]*Port[[:space:]])/#\\1/I' {} +"
                .to_string(),
        );
        sshd_steps.push(sshd_directive_cmd("Port", &port.to_string()));
        expected.push(format!("port {port}"));
    }

    if sshd_steps.is_empty() && !config.enable_ufw {
        return Ok(steps);
    }

    steps.push(format!(
        "sudo sh <<'FORGESSH_GUARD'\n{}FORGESSH_GUARD",
        ARM_GUARD_SCRIPT.replace("\r\n", "\n")
    ));

    if !sshd_steps.is_empty() {
        steps.push(
            "sudo grep -qiE '^[[:space:]]*Include[[:space:]]+/etc/ssh/sshd_config\\.d/\\*\\.conf' /etc/ssh/sshd_config || sudo sed -i '1i Include /etc/ssh/sshd_config.d/*.conf' /etc/ssh/sshd_config"
                .to_string(),
        );
        steps.extend(sshd_steps);
        steps.push(sshd_check_cmd(&expected));
    }

    if config.enable_ufw {
        steps.push("sudo ufw default deny incoming".to_string());
        steps.push("sudo ufw default allow outgoing".to_string());
        match config.custom_ssh_port {
            Some(port) => steps.push(format!("sudo ufw allow {port}/tcp")),
            None => steps.push(format!("sudo ufw allow \"{CURRENT_SSH_PORT}/tcp\"")),
        }
        let mut allowed_ports: Vec<u16> = config.custom_ssh_port.into_iter().collect();
        for &port in &config.ufw_allowed_ports {
            if port > 0 && !allowed_ports.contains(&port) {
                allowed_ports.push(port);
                steps.push(format!("sudo ufw allow {port}/tcp"));
            }
        }
        steps.push("sudo ufw --force enable".to_string());
    } else if let Some(port) = config.custom_ssh_port {
        steps.push(format!(
            "if command -v ufw >/dev/null 2>&1 && sudo ufw status | grep -q '^Status: active'; then sudo ufw allow {port}/tcp; fi"
        ));
    }

    if !expected.is_empty() {
        steps.push("sudo sh /var/lib/forgessh/ssh-guard/restart-ssh.sh".to_string());
    }

    Ok(steps)
}

#[cfg(test)]
mod tests {
    use super::*;

    const ROOT_KEY: HardeningContext = HardeningContext {
        is_root: true,
        uses_key: true,
    };
    const USER_KEY: HardeningContext = HardeningContext {
        is_root: false,
        uses_key: true,
    };
    const ROOT_PASSWORD: HardeningContext = HardeningContext {
        is_root: true,
        uses_key: false,
    };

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

    fn position(steps: &[String], needle: &str) -> usize {
        steps
            .iter()
            .position(|s| s.contains(needle))
            .unwrap_or_else(|| panic!("adım bulunamadı: {needle}"))
    }

    #[test]
    fn empty_config_generates_no_steps() {
        assert!(generate_hardening_steps(&empty_config(), ROOT_KEY)
            .unwrap()
            .is_empty());
    }

    #[test]
    fn full_hardening_arms_guard_after_installs_and_before_any_access_change() {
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

        let steps = generate_hardening_steps(&cfg, USER_KEY).unwrap();
        let guard = position(&steps, "FORGESSH_GUARD");
        assert!(position(&steps, "authorized_keys") < guard);
        assert!(position(&steps, "apt-get install -y ufw fail2ban python3-systemd unattended-upgrades") < guard);
        assert!(guard < position(&steps, "echo 'PermitRootLogin no'"));
        assert!(guard < position(&steps, "echo 'PasswordAuthentication no'"));
        assert!(guard < position(&steps, "echo 'Port 2222'"));
        assert!(position(&steps, "ufw allow 2222/tcp") < position(&steps, "ufw --force enable"));
        assert!(steps.last().unwrap().contains("restart-ssh.sh"));
        assert_eq!(
            steps.iter().filter(|s| s.as_str() == "sudo ufw allow 2222/tcp").count(),
            1
        );
        assert!(steps.contains(&"sudo ufw allow 443/tcp".to_string()));
    }

    #[test]
    fn root_connection_keeps_key_login_open() {
        let mut cfg = empty_config();
        cfg.disable_root_login = true;

        let joined = generate_hardening_steps(&cfg, ROOT_KEY).unwrap().join("\n");
        assert!(joined.contains("PermitRootLogin prohibit-password"));
        assert!(!joined.contains("PermitRootLogin no"));
    }

    #[test]
    fn password_connection_cannot_lock_itself_out() {
        let mut cfg = empty_config();
        cfg.disable_password_auth = true;
        assert!(generate_hardening_steps(&cfg, ROOT_PASSWORD).is_err());

        let mut cfg = empty_config();
        cfg.disable_root_login = true;
        assert!(generate_hardening_steps(&cfg, ROOT_PASSWORD).is_err());
    }

    #[test]
    fn ufw_allows_the_port_the_session_really_uses() {
        let mut cfg = empty_config();
        cfg.enable_ufw = true;
        cfg.ufw_allowed_ports = vec![443];

        let steps = generate_hardening_steps(&cfg, ROOT_KEY).unwrap();
        assert!(!steps.iter().any(|s| s == "sudo ufw allow 22/tcp"));
        assert!(position(&steps, "SSH_CONNECTION") < position(&steps, "ufw --force enable"));
        assert!(steps.contains(&"sudo ufw allow 443/tcp".to_string()));
    }

    #[test]
    fn termux_rejects_linux_hardening_steps() {
        let mut cfg = empty_config();
        cfg.enable_ufw = true;

        assert!(generate_hardening_steps_for_type(&cfg, ROOT_KEY, ServerType::Termux, false).is_err());
        assert!(generate_hardening_steps_for_type(&cfg, ROOT_KEY, ServerType::Auto, true).is_err());
        assert!(generate_hardening_steps_for_type(&cfg, ROOT_KEY, ServerType::Linux, false).is_ok());
    }
}
