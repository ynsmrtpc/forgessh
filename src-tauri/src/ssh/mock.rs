use async_trait::async_trait;

use super::transport::{CommandOutput, SshConnectionConfig, SshError, SshTransport};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum MockProfile {
    UbuntuX86,
    DebianArm64,
}

/// Gerçek SSH sunucusu olmadan UI ve keşif/kurulum akışlarını test etmek için
/// izole sahte SSH taşıyıcısı.
pub struct MockSshTransport {
    host: String,
    connected: bool,
    profile: MockProfile,
}

impl Default for MockSshTransport {
    fn default() -> Self {
        Self::new()
    }
}

impl MockSshTransport {
    pub fn new() -> Self {
        Self {
            host: String::new(),
            connected: false,
            profile: MockProfile::UbuntuX86,
        }
    }

    fn resolve_profile(host: &str) -> MockProfile {
        let normalized = host.to_lowercase();
        if normalized.contains("10.0.14.2") || normalized.contains("arm") {
            MockProfile::DebianArm64
        } else {
            MockProfile::UbuntuX86
        }
    }

    fn ok_output(stdout: impl Into<String>) -> CommandOutput {
        CommandOutput {
            stdout: stdout.into(),
            stderr: String::new(),
            exit_code: 0,
        }
    }

    fn err_output(stderr: impl Into<String>, exit_code: i32) -> CommandOutput {
        CommandOutput {
            stdout: String::new(),
            stderr: stderr.into(),
            exit_code,
        }
    }

    fn exec_detect_tool(&self, tool: &str) -> CommandOutput {
        match (self.profile, tool) {
            (MockProfile::UbuntuX86, "docker") => {
                Self::ok_output("Docker version 27.3.1, build ce12230\n")
            }
            (MockProfile::UbuntuX86, "postgres") => {
                Self::ok_output("psql (PostgreSQL) 16.4 (Ubuntu 16.4-1.pgdg24.04+1)\n")
            }
            (MockProfile::UbuntuX86, "ufw") => Self::ok_output("ufw 0.36.2\n"),
            (MockProfile::DebianArm64, "docker") => {
                Self::ok_output("Docker version 27.2.0, build 3ab4256\n")
            }
            _ => Self::err_output(format!("{tool}: command not found\n"), 1),
        }
    }
}

#[async_trait]
impl SshTransport for MockSshTransport {
    async fn connect(&mut self, config: &SshConnectionConfig) -> Result<(), SshError> {
        if config.host.trim().is_empty() {
            return Err(SshError::ConnectionFailed(
                "Sunucu adresi boş olamaz".to_string(),
            ));
        }

        self.host = config.host.clone();
        self.profile = Self::resolve_profile(&config.host);
        self.connected = true;
        Ok(())
    }

    async fn exec(&self, command: &str) -> Result<CommandOutput, SshError> {
        if !self.connected {
            return Err(SshError::ConnectionFailed(
                "Aktif SSH bağlantısı bulunamadı".to_string(),
            ));
        }

        let cmd = command.trim();
        let lower = cmd.to_lowercase();

        if lower.contains("/etc/os-release") {
            let output = match self.profile {
                MockProfile::UbuntuX86 => concat!(
                    "PRETTY_NAME=\"Ubuntu 24.04.1 LTS\"\n",
                    "NAME=\"Ubuntu\"\n",
                    "VERSION_ID=\"24.04\"\n",
                    "VERSION=\"24.04.1 LTS (Noble Numbat)\"\n",
                    "ID=ubuntu\n",
                    "ID_LIKE=debian\n",
                ),
                MockProfile::DebianArm64 => concat!(
                    "PRETTY_NAME=\"Debian GNU/Linux 12 (bookworm)\"\n",
                    "NAME=\"Debian GNU/Linux\"\n",
                    "VERSION_ID=\"12\"\n",
                    "VERSION=\"12 (bookworm)\"\n",
                    "ID=debian\n",
                ),
            };
            return Ok(Self::ok_output(output));
        }

        if lower.contains("uname -r") {
            let kernel = match self.profile {
                MockProfile::UbuntuX86 => "6.8.0-45-generic\n",
                MockProfile::DebianArm64 => "6.1.0-25-arm64\n",
            };
            return Ok(Self::ok_output(kernel));
        }

        if lower.contains("uname -m") {
            let arch = match self.profile {
                MockProfile::UbuntuX86 => "x86_64\n",
                MockProfile::DebianArm64 => "aarch64\n",
            };
            return Ok(Self::ok_output(arch));
        }

        if lower == "nproc" || lower.starts_with("nproc ") {
            let cores = match self.profile {
                MockProfile::UbuntuX86 => "4\n",
                MockProfile::DebianArm64 => "2\n",
            };
            return Ok(Self::ok_output(cores));
        }

        if lower.contains("free -m") {
            let mem = match self.profile {
                MockProfile::UbuntuX86 => concat!(
                    "               total        used        free      shared  buff/cache   available\n",
                    "Mem:            4096        1420        1380          42        1296        2410\n",
                    "Swap:           1024         128         896\n",
                ),
                MockProfile::DebianArm64 => concat!(
                    "               total        used        free      shared  buff/cache   available\n",
                    "Mem:            2048         612         890          18         546        1280\n",
                    "Swap:              0           0           0\n",
                ),
            };
            return Ok(Self::ok_output(mem));
        }

        if lower.contains("df -bg /") {
            let disk = match self.profile {
                MockProfile::UbuntuX86 => concat!(
                    "Filesystem     1G-blocks  Used Available Use% Mounted on\n",
                    "/dev/sda1            80G   22G       54G  29% /\n",
                ),
                MockProfile::DebianArm64 => concat!(
                    "Filesystem     1G-blocks  Used Available Use% Mounted on\n",
                    "/dev/vda1            40G   11G       27G  29% /\n",
                ),
            };
            return Ok(Self::ok_output(disk));
        }

        if lower.contains("ss -tulpn") {
            let sockets = match self.profile {
                MockProfile::UbuntuX86 => concat!(
                    "Netid State  Recv-Q Send-Q Local Address:Port  Peer Address:PortProcess\n",
                    "tcp   LISTEN 0      128    0.0.0.0:22          0.0.0.0:*    users:((\"sshd\",pid=904,fd=3))\n",
                    "tcp   LISTEN 0      511    0.0.0.0:80          0.0.0.0:*    users:((\"nginx\",pid=1142,fd=6))\n",
                    "tcp   LISTEN 0      511    0.0.0.0:443         0.0.0.0:*    users:((\"nginx\",pid=1142,fd=7))\n",
                    "tcp   LISTEN 0      128    127.0.0.1:5432      0.0.0.0:*    users:((\"postgres\",pid=1288,fd=5))\n",
                ),
                MockProfile::DebianArm64 => concat!(
                    "Netid State  Recv-Q Send-Q Local Address:Port  Peer Address:PortProcess\n",
                    "tcp   LISTEN 0      128    0.0.0.0:22          0.0.0.0:*    users:((\"sshd\",pid=812,fd=3))\n",
                    "tcp   LISTEN 0      4096   0.0.0.0:8080        0.0.0.0:*    users:((\"docker-proxy\",pid=1402,fd=4))\n",
                ),
            };
            return Ok(Self::ok_output(sockets));
        }

        // Kurulum / swap / hardening komutları detect_cmd eşleşmelerinden önce kontrol edilir;
        // ör. "apt-get install -y nginx" kurulum komutu olarak başarıyla tamamlanmalıdır.
        let is_install_or_system_cmd = [
            "apt-get",
            "curl",
            "systemctl",
            "fallocate",
            "mkswap",
            "swapon",
            "sed",
            "mkdir",
        ]
        .iter()
        .any(|prefix| lower.contains(prefix));

        let is_ufw_action = lower.contains("ufw ")
            && !lower.contains("--version")
            && !lower.contains("command -v")
            && !lower.contains("which ")
            && !lower.contains("ufw status");

        if is_install_or_system_cmd || is_ufw_action {
            return Ok(Self::ok_output(format!("[mock:{}] ok: {cmd}\n", self.host)));
        }

        // Paket / servis tespit komutları
        let detect_tools = [
            ("docker", &["docker"][..]),
            ("nginx", &["nginx"][..]),
            ("postgres", &["postgres", "psql"][..]),
            ("ufw", &["ufw"][..]),
            ("fail2ban", &["fail2ban"][..]),
            ("caddy", &["caddy"][..]),
            ("redis", &["redis"][..]),
            ("node", &["node"][..]),
            ("tailscale", &["tailscale"][..]),
        ];

        for (canonical, aliases) in detect_tools {
            if aliases.iter().any(|alias| lower.contains(alias)) {
                return Ok(self.exec_detect_tool(canonical));
            }
        }

        if lower == "hostname" {
            return Ok(Self::ok_output(format!("{}\n", self.host)));
        }

        Ok(Self::err_output(format!("mock: unsupported command: {cmd}\n"), 127))
    }

    async fn disconnect(&mut self) -> Result<(), SshError> {
        self.connected = false;
        Ok(())
    }

    fn is_connected(&self) -> bool {
        self.connected
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn test_config(host: &str) -> SshConnectionConfig {
        SshConnectionConfig {
            host: host.to_string(),
            port: 22,
            username: "root".to_string(),
            private_key_path: None,
            password: None,
        }
    }

    #[tokio::test]
    async fn ubuntu_profile_returns_expected_system_and_detect_outputs() {
        let mut transport = MockSshTransport::new();
        assert!(!transport.is_connected());

        transport
            .connect(&test_config("192.168.1.50"))
            .await
            .expect("connect should succeed");
        assert!(transport.is_connected());

        let os = transport.exec("cat /etc/os-release").await.unwrap();
        assert_eq!(os.exit_code, 0);
        assert!(os.stdout.contains("Ubuntu 24.04.1 LTS"));

        let arch = transport.exec("uname -m").await.unwrap();
        assert_eq!(arch.stdout.trim(), "x86_64");

        let kernel = transport.exec("uname -r").await.unwrap();
        assert_eq!(kernel.stdout.trim(), "6.8.0-45-generic");

        let nproc = transport.exec("nproc").await.unwrap();
        assert_eq!(nproc.stdout.trim(), "4");

        let mem = transport.exec("free -m").await.unwrap();
        assert!(mem.stdout.contains("4096"));
        assert!(mem.stdout.contains("1024"));

        let disk = transport.exec("df -BG /").await.unwrap();
        assert!(disk.stdout.contains("80G"));

        let ss = transport.exec("ss -tulpn").await.unwrap();
        assert!(ss.stdout.contains(":22"));
        assert!(ss.stdout.contains(":80"));
        assert!(ss.stdout.contains(":443"));
        assert!(ss.stdout.contains(":5432"));

        assert_eq!(transport.exec("docker --version").await.unwrap().exit_code, 0);
        assert_eq!(transport.exec("psql --version").await.unwrap().exit_code, 0);
        assert_eq!(transport.exec("ufw --version").await.unwrap().exit_code, 0);
        assert_eq!(transport.exec("nginx -v").await.unwrap().exit_code, 1);
        assert_eq!(transport.exec("redis-server --version").await.unwrap().exit_code, 1);

        let install = transport
            .exec("apt-get install -y nginx && systemctl enable nginx")
            .await
            .unwrap();
        assert_eq!(install.exit_code, 0);

        let hardening = transport.exec("ufw allow 22/tcp").await.unwrap();
        assert_eq!(hardening.exit_code, 0);

        transport.disconnect().await.unwrap();
        assert!(!transport.is_connected());
    }

    #[tokio::test]
    async fn arm_profile_returns_debian_arm64_and_minimal_tools() {
        let mut transport = MockSshTransport::new();
        transport
            .connect(&test_config("10.0.14.2"))
            .await
            .expect("connect should succeed");

        let os = transport.exec("cat /etc/os-release").await.unwrap();
        assert!(os.stdout.contains("Debian GNU/Linux 12"));

        let arch = transport.exec("uname -m").await.unwrap();
        assert_eq!(arch.stdout.trim(), "aarch64");

        let kernel = transport.exec("uname -r").await.unwrap();
        assert_eq!(kernel.stdout.trim(), "6.1.0-25-arm64");

        let nproc = transport.exec("nproc").await.unwrap();
        assert_eq!(nproc.stdout.trim(), "2");

        let mem = transport.exec("free -m").await.unwrap();
        assert!(mem.stdout.contains("2048"));
        assert!(mem.stdout.contains("Swap:              0"));

        let ss = transport.exec("ss -tulpn").await.unwrap();
        assert!(ss.stdout.contains(":22"));
        assert!(ss.stdout.contains(":8080"));
        assert!(!ss.stdout.contains(":5432"));

        assert_eq!(transport.exec("docker --version").await.unwrap().exit_code, 0);
        assert_eq!(transport.exec("psql --version").await.unwrap().exit_code, 1);
        assert_eq!(transport.exec("ufw --version").await.unwrap().exit_code, 1);
        assert_eq!(transport.exec("tailscale version").await.unwrap().exit_code, 1);
    }

    #[tokio::test]
    async fn exec_requires_active_connection() {
        let transport = MockSshTransport::new();
        let result = transport.exec("uname -m").await;
        assert!(matches!(result, Err(SshError::ConnectionFailed(_))));
    }
}
