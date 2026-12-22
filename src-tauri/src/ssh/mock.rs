use async_trait::async_trait;

use crate::models::ServerType;

use super::transport::{CommandOutput, SshConnectionConfig, SshError, SshTransport};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum MockProfile {
    UbuntuX86,
    DebianArm64,
    AaPanelLinux,
    TermuxAndroid,
}

/// Bağlantı yapılandırmasının mock modda Termux profilini seçip seçmeyeceğini belirler.
pub(crate) fn is_termux_mock_config(config: &SshConnectionConfig) -> bool {
    MockSshTransport::resolve_profile(config) == MockProfile::TermuxAndroid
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

    fn resolve_profile(config: &SshConnectionConfig) -> MockProfile {
        match config.server_type {
            ServerType::Termux => return MockProfile::TermuxAndroid,
            ServerType::Linux => {
                let normalized = config.host.to_lowercase();
                if normalized.contains("aapanel") || normalized.contains("panel") {
                    return MockProfile::AaPanelLinux;
                }
                if normalized.contains("10.0.14.2") || normalized.contains("arm") {
                    return MockProfile::DebianArm64;
                }
                return MockProfile::UbuntuX86;
            }
            ServerType::Auto => {}
        }

        let normalized = config.host.to_lowercase();
        if normalized.contains("termux") || normalized.contains("poco") || config.port == 8022 {
            MockProfile::TermuxAndroid
        } else if normalized.contains("aapanel") || normalized.contains("panel") {
            MockProfile::AaPanelLinux
        } else if normalized.contains("10.0.14.2") || normalized.contains("arm") {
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
            (MockProfile::AaPanelLinux, "nginx") => Self::ok_output("nginx version: nginx/1.24.0\n"),
            (MockProfile::AaPanelLinux, "docker") => {
                Self::ok_output("Docker version 27.3.1, build ce12230\n")
            }
            (MockProfile::DebianArm64, "docker") => {
                Self::ok_output("Docker version 27.2.0, build 3ab4256\n")
            }
            (MockProfile::TermuxAndroid, "node") => Self::ok_output("v22.11.0\n"),
            (MockProfile::TermuxAndroid, "git") => Self::ok_output("git version 2.47.0\n"),
            _ => Self::err_output(format!("{tool}: command not found\n"), 1),
        }
    }

    fn mock_web_provider_probe(&self) -> CommandOutput {
        let provider = match self.profile {
            MockProfile::AaPanelLinux => "aapanel",
            MockProfile::TermuxAndroid => "termux",
            MockProfile::UbuntuX86 | MockProfile::DebianArm64 => "native_linux",
        };
        Self::ok_output(format!("__WEB_PROBE__\nPROVIDER={provider}\n"))
    }

    fn mock_aapanel_probe_output(&self) -> CommandOutput {
        Self::ok_output(concat!(
            "__AAPANEL_PROBE__\n",
            "DETECTED=1\n",
            "PORT=7800\n",
            "USE_TLS=1\n",
            "VERSION=7.0.14\n",
            "HAS_ENTRANCE=1\n",
            "API_ENABLED=1\n",
            "PANEL_STATUS=Bt-Panel (pid 2210) already running\n",
            "WEBSERVER=nginx\n",
            "DB_ENGINE=mariadb\n",
            "PM2=1\n",
            "__DB_SITES__\n",
            "1|magaza.ornek.com|/www/wwwroot/magaza.ornek.com|1|PHP\n",
            "2|api.ornek.com|/www/wwwroot/api.ornek.com|1|Proxy\n",
            "__DB_DOMAINS__\n",
            "1|magaza.ornek.com|80\n",
            "2|api.ornek.com|80\n",
            "__DB_DATABASES__\n",
            "10|magaza_db|magaza_usr|127.0.0.1|MySQL\n",
            "__DB_FTPS__\n",
            "4|magaza_ftp|/www/wwwroot/magaza.ornek.com|1\n",
            "__AAPANEL_CERTS__\n",
            "__CERT__=magaza.ornek.com|/www/server/panel/vhost/cert/magaza.ornek.com/fullchain.pem\n",
            "notAfter=Jun 15 12:00:00 2027 GMT\n",
            "issuer=C = US, O = Let's Encrypt, CN = R11\n",
            "__AAPANEL_END__\n",
        ))
    }

    fn mock_native_linux_probe_output(&self) -> CommandOutput {
        Self::ok_output(concat!(
            "__NATIVE_PROBE__\n",
            "WEBSERVER=nginx\n",
            "NGINX=1\n",
            "CADDY=0\n",
            "CERTBOT=1\n",
            "PM2=1\n",
            "DB_ENGINE=mariadb\n",
            "__NGINX_ENABLED__\n",
            "kurumsal.ornek.com\n",
            "__NGINX_SITES__\n",
            "__SITE__=kurumsal.ornek.com|/etc/nginx/sites-available/kurumsal.ornek.com\n",
            "server {\n",
            "    listen 443 ssl;\n",
            "    server_name kurumsal.ornek.com;\n",
            "    root /var/www/kurumsal;\n",
            "    fastcgi_pass unix:/run/php/php8.3-fpm.sock;\n",
            "}\n",
            "__SITE__=staging.ornek.com|/etc/nginx/sites-available/staging.ornek.com\n",
            "server {\n",
            "    listen 80;\n",
            "    server_name staging.ornek.com;\n",
            "    proxy_pass http://127.0.0.1:3000;\n",
            "}\n",
            "__CADDYFILE__\n",
            "__DATABASES__\n",
            "kurumsal_db\t15728640\t18\n",
            "analytics_db\t4194304\t7\n",
            "__CERTS__\n",
            "__CERT__=kurumsal.ornek.com|/etc/letsencrypt/live/kurumsal.ornek.com/fullchain.pem\n",
            "notAfter=Mar 20 12:00:00 2027 GMT\n",
            "issuer=C = US, O = Let's Encrypt, CN = E6\n",
            "__NATIVE_END__\n",
        ))
    }

    fn mock_termux_web_probe_output(&self) -> CommandOutput {
        Self::ok_output(concat!(
            "__TERMUX_WEB_PROBE__\n",
            "HOME=/data/data/com.termux/files/home\n",
            "NGINX=1\n",
            "DB_ENGINE=mariadb\n",
            "PM2=1\n",
            "HAS_DEFAULT=1\n",
            "__TERMUX_SITES__\n",
            "__SITE__=notlar.conf\n",
            "server {\n",
            "    listen 8120;\n",
            "    server_name _;\n",
            "    root /data/data/com.termux/files/home/www/notlar;\n",
            "    include php.inc;\n",
            "}\n",
            "__SITE__=eski-demo.conf.off\n",
            "server {\n",
            "    listen 8130;\n",
            "    server_name _;\n",
            "    root /data/data/com.termux/files/home/www/eski-demo;\n",
            "}\n",
            "__TERMUX_DBS__\n",
            "termux_panel\t2097152\t9\n",
            "__TERMUX_WEB_END__\n",
        ))
    }

    fn mock_pm2_jlist_output(&self) -> CommandOutput {
        match self.profile {
            MockProfile::TermuxAndroid => Self::ok_output(concat!(
                "[{\"name\":\"durum-bot\",\"pm_id\":0,\"pid\":13401,\"pm2_env\":{\"status\":\"online\",\"pm_uptime\":1766100000000,\"restart_time\":1},\"monit\":{\"memory\":62914560,\"cpu\":0.4}}]"
            )),
            _ => Self::ok_output(concat!(
                "[{\"name\":\"api-gateway\",\"pm_id\":0,\"pid\":4420,\"pm2_env\":{\"status\":\"online\",\"pm_uptime\":1766000000000,\"restart_time\":2},\"monit\":{\"memory\":134217728,\"cpu\":1.8}},",
                "{\"name\":\"queue-worker\",\"pm_id\":1,\"pid\":0,\"pm2_env\":{\"status\":\"stopped\",\"restart_time\":0},\"monit\":{\"memory\":0,\"cpu\":0}}]"
            )),
        }
    }

    fn mock_termux_status_output() -> CommandOutput {
        Self::ok_output(concat!(
            "__TERMUX_STATUS__\n",
            "TERMUX_VERSION=0.118.1\n",
            "PREFIX=/data/data/com.termux/files/usr\n",
            "HOME=/data/data/com.termux/files/home\n",
            "UNAME_O=Android\n",
            "ANDROID_VERSION=13\n",
            "DEVICE_MODEL=POCO M3 Pro 5G\n",
            "NOW=1766152000\n",
            "API=1\n",
            "SERVICES=1\n",
            "STORAGE=1\n",
            "PANEL=1\n",
            "WAKELOCK_STATE=active\n",
            "BAT_MTIME=1766151985\n",
            "__BAT_JSON_START__\n",
            "{\"health\":\"GOOD\",\"percentage\":82,\"plugged\":\"PLUGGED_AC\",\"status\":\"CHARGING\",\"temperature\":31.4,\"voltage\":4210,\"current\":850}\n",
            "__BAT_JSON_END__\n",
            "WIFI_MTIME=1766151982\n",
            "__WIFI_JSON_START__\n",
            "{\"ip\":\"192.168.1.44\",\"ssid\":\"HomeNet-5G\",\"rssi\":-52,\"link_speed_mbps\":433,\"frequency_mhz\":5180}\n",
            "__WIFI_JSON_END__\n",
        ))
    }

    fn mock_termux_services_output() -> CommandOutput {
        Self::ok_output(concat!(
            "__SV_DIR__=/data/data/com.termux/files/usr/var/service\n",
            "__SVC__|sshd|0|1|run: sshd: (pid 10112) 86420s; run: log: (pid 10113) 86420s\n",
            "__SVC__|nginx|0|1|run: nginx: (pid 11420) 41250s; run: log: (pid 11421) 41250s\n",
            "__SVC__|php-fpm|0|1|run: php-fpm: (pid 11488) 41240s; run: log: (pid 11489) 41240s\n",
            "__SVC__|mysqld|1|1|down: mysqld: 3600s, normally up\n",
            "__SVC__|ttyd|0|1|run: ttyd: (pid 12004) 19820s; run: log: (pid 12005) 19820s\n",
            "__SVC__|tailscaled|0|1|down: tailscaled: 900s, normally up\n",
            "__SVC__|durum|0|1|run: durum: (pid 12550) 8420s; run: log: (pid 12551) 8420s\n",
        ))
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
        self.profile = Self::resolve_profile(config);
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

        // Web yığını (aaPanel, Native Linux Nginx/DB/SSL, Termux Web & PM2) yoklama ve işlemleri
        if lower.contains("__web_probe__") {
            return Ok(self.mock_web_provider_probe());
        }
        if lower.contains("__aapanel_probe__") {
            return Ok(self.mock_aapanel_probe_output());
        }
        if lower.contains("__native_probe__") {
            return Ok(self.mock_native_linux_probe_output());
        }
        if lower == "sudo -n true" {
            return Ok(Self::ok_output(""));
        }
        if lower.contains("__apt_status__") {
            return Ok(Self::ok_output(concat!(
                "__APT_STATUS__\n",
                "REFRESHED=1766152000\n",
                "AUTO=0\n",
                "REBOOT=1\n",
                "REBOOT_PKG=linux-image-6.8.0-50-generic\n",
                "Inst openssl [3.0.13-0ubuntu3.4] (3.0.13-0ubuntu3.6 Ubuntu:24.04/noble-security [amd64])\n",
                "Inst vim [2:9.1.0016-1ubuntu7.3] (2:9.1.0016-1ubuntu7.8 Ubuntu:24.04/noble-updates [amd64])\n",
            )));
        }
        if lower.contains("__termux_web_probe__") {
            return Ok(self.mock_termux_web_probe_output());
        }
        if lower.contains("pm2 jlist") {
            return Ok(self.mock_pm2_jlist_output());
        }
        if lower.contains("pm2 logs") || lower.contains(".pm2/logs") {
            return Ok(Self::ok_output(
                "__LOG_PATH__=pm2:mock-app\n2026-12-19 14:00:01 [info] server listening\n2026-12-19 14:05:12 [info] healthcheck ok\n",
            ));
        }
        if lower.contains("__cfg_path__=") {
            let cfg_path = match self.profile {
                MockProfile::AaPanelLinux => "/www/server/panel/vhost/nginx/magaza.ornek.com.conf",
                MockProfile::TermuxAndroid => "/data/data/com.termux/files/home/sites/notlar.conf",
                _ => "/etc/nginx/sites-available/kurumsal.ornek.com",
            };
            return Ok(Self::ok_output(format!(
                "__CFG_PATH__={cfg_path}\nserver {{\n    listen 80;\n    server_name mock.ornek.com;\n    root /var/www/mock;\n}}\n"
            )));
        }
        if lower.contains("/etc/nginx/sites-available/")
            && lower.contains("cat ")
            && !lower.contains("base64")
        {
            return Ok(Self::ok_output(
                "server {\n    listen 443 ssl;\n    server_name kurumsal.ornek.com;\n    root /var/www/kurumsal;\n}\n",
            ));
        }
        if lower.contains("__backup_path__=") {
            let path = if self.profile == MockProfile::TermuxAndroid {
                "/data/data/com.termux/files/home/backups/termux_panel-20261219-140000.sql.gz"
            } else {
                "/var/backups/forgessh/kurumsal_db-20261219-140000.sql.gz"
            };
            return Ok(Self::ok_output(format!("__BACKUP_PATH__={path}\n")));
        }
        if lower.contains("nginx -t")
            || lower.contains("nginx -p ")
            || lower.contains("certbot renew")
            || lower.contains("pm2 start ")
            || lower.contains("pm2 stop ")
            || lower.contains("pm2 restart ")
            || lower.contains("pm2 delete ")
            || lower.contains("create database ")
            || lower.contains("drop database ")
        {
            return Ok(Self::ok_output(format!("[mock:{}] ok: {cmd}\n", self.host)));
        }

        // Termux özel durum, runit servis ve log yoklamaları
        if lower.contains("__termux_status__") {
            return if self.profile == MockProfile::TermuxAndroid {
                Ok(Self::mock_termux_status_output())
            } else {
                Ok(Self::ok_output(concat!(
                    "__TERMUX_STATUS__\n",
                    "TERMUX_VERSION=\n",
                    "PREFIX=/usr\n",
                    "HOME=/root\n",
                    "UNAME_O=GNU/Linux\n",
                    "ANDROID_VERSION=\n",
                    "DEVICE_MODEL=\n",
                    "NOW=1766152000\n",
                    "API=0\n",
                    "SERVICES=0\n",
                    "STORAGE=0\n",
                    "PANEL=0\n",
                )))
            };
        }

        if lower.contains("__sv_dir__") {
            return if self.profile == MockProfile::TermuxAndroid {
                Ok(Self::mock_termux_services_output())
            } else {
                Ok(Self::ok_output("__SV_MISSING__\n/data/data/com.termux/files/usr/var/service\n"))
            };
        }

        if lower.contains("__log_path__") {
            if self.profile == MockProfile::TermuxAndroid {
                return Ok(Self::ok_output(concat!(
                    "__LOG_PATH__=/data/data/com.termux/files/usr/var/log/sv/nginx/current\n",
                    "2026-12-19_13:40:12.40120 [notice] start runit logger\n",
                    "2026-12-19_13:40:13.00412 [notice] nginx: configuration file syntax is ok\n",
                    "2026-12-19_13:40:13.10599 [notice] listening on 0.0.0.0:8080\n",
                )));
            }
            return Ok(Self::ok_output(
                "__LOG_PATH__=/data/data/com.termux/files/usr/var/log/sv/nginx/current\n__LOG_MISSING__\n",
            ));
        }

        if self.profile == MockProfile::TermuxAndroid
            && (lower.contains("sv start")
                || lower.contains("sv stop")
                || lower.contains("sv restart")
                || lower.contains("sv hup")
                || lower.contains("/down")
                || lower.contains("termux-wake-lock")
                || lower.contains("termux-wake-unlock"))
        {
            return Ok(Self::ok_output(format!("[mock:{}] ok: {cmd}\n", self.host)));
        }

        // Ortam yoklama (discovery/scanner.rs)
        if lower.contains("termux_version=") && lower.contains("uname_o=") {
            let probe = match self.profile {
                MockProfile::TermuxAndroid => concat!(
                    "TERMUX_VERSION=0.118.1\n",
                    "PREFIX=/data/data/com.termux/files/usr\n",
                    "HOME=/data/data/com.termux/files/home\n",
                    "UNAME_O=Android\n",
                    "ANDROID_VERSION=13\n",
                    "DEVICE_MODEL=POCO M3 Pro 5G\n",
                ),
                MockProfile::UbuntuX86 | MockProfile::AaPanelLinux | MockProfile::DebianArm64 => concat!(
                    "TERMUX_VERSION=\n",
                    "PREFIX=\n",
                    "HOME=/root\n",
                    "UNAME_O=GNU/Linux\n",
                    "ANDROID_VERSION=\n",
                    "DEVICE_MODEL=\n",
                ),
            };
            return Ok(Self::ok_output(probe));
        }

        if lower.contains("/etc/os-release") {
            return match self.profile {
                MockProfile::UbuntuX86 | MockProfile::AaPanelLinux => Ok(Self::ok_output(concat!(
                    "PRETTY_NAME=\"Ubuntu 24.04.1 LTS\"\n",
                    "NAME=\"Ubuntu\"\n",
                    "VERSION_ID=\"24.04\"\n",
                    "VERSION=\"24.04.1 LTS (Noble Numbat)\"\n",
                    "ID=ubuntu\n",
                    "ID_LIKE=debian\n",
                ))),
                MockProfile::DebianArm64 => Ok(Self::ok_output(concat!(
                    "PRETTY_NAME=\"Debian GNU/Linux 12 (bookworm)\"\n",
                    "NAME=\"Debian GNU/Linux\"\n",
                    "VERSION_ID=\"12\"\n",
                    "VERSION=\"12 (bookworm)\"\n",
                    "ID=debian\n",
                ))),
                MockProfile::TermuxAndroid => Ok(Self::err_output(
                    "cat: /etc/os-release: No such file or directory\n",
                    1,
                )),
            };
        }

        if lower.contains("uname -r") {
            let kernel = match self.profile {
                MockProfile::UbuntuX86 | MockProfile::AaPanelLinux => "6.8.0-45-generic\n",
                MockProfile::DebianArm64 => "6.1.0-25-arm64\n",
                MockProfile::TermuxAndroid => "4.14.186-perf+\n",
            };
            return Ok(Self::ok_output(kernel));
        }

        if lower.contains("uname -m") {
            let arch = match self.profile {
                MockProfile::UbuntuX86 | MockProfile::AaPanelLinux => "x86_64\n",
                MockProfile::DebianArm64 | MockProfile::TermuxAndroid => "aarch64\n",
            };
            return Ok(Self::ok_output(arch));
        }

        if lower == "nproc" || lower.starts_with("nproc ") {
            let cores = match self.profile {
                MockProfile::UbuntuX86 | MockProfile::AaPanelLinux => "4\n",
                MockProfile::DebianArm64 => "2\n",
                MockProfile::TermuxAndroid => "8\n",
            };
            return Ok(Self::ok_output(cores));
        }

        if lower.contains("free -m") {
            return match self.profile {
                MockProfile::UbuntuX86 | MockProfile::AaPanelLinux => Ok(Self::ok_output(concat!(
                    "               total        used        free      shared  buff/cache   available\n",
                    "Mem:            4096        1420        1380          42        1296        2410\n",
                    "Swap:           1024         128         896\n",
                ))),
                MockProfile::DebianArm64 => Ok(Self::ok_output(concat!(
                    "               total        used        free      shared  buff/cache   available\n",
                    "Mem:            2048         612         890          18         546        1280\n",
                    "Swap:              0           0           0\n",
                ))),
                MockProfile::TermuxAndroid => Ok(Self::err_output("free: command not found\n", 127)),
            };
        }

        if lower.contains("/proc/meminfo") {
            return match self.profile {
                MockProfile::TermuxAndroid => Ok(Self::ok_output(concat!(
                    "MemTotal:        5908480 kB\n",
                    "MemFree:          921600 kB\n",
                    "MemAvailable:    3125248 kB\n",
                    "Buffers:          102400 kB\n",
                    "Cached:          1900544 kB\n",
                    "SwapTotal:             0 kB\n",
                    "SwapFree:              0 kB\n",
                ))),
                _ => Ok(Self::err_output("mock: unused /proc/meminfo\n", 1)),
            };
        }

        if lower.contains("df -bg /") {
            let disk = match self.profile {
                MockProfile::UbuntuX86 | MockProfile::AaPanelLinux => concat!(
                    "Filesystem     1G-blocks  Used Available Use% Mounted on\n",
                    "/dev/sda1            80G   22G       54G  29% /\n",
                ),
                MockProfile::DebianArm64 => concat!(
                    "Filesystem     1G-blocks  Used Available Use% Mounted on\n",
                    "/dev/vda1            40G   11G       27G  29% /\n",
                ),
                MockProfile::TermuxAndroid => {
                    return Ok(Self::err_output("df: /: Permission denied\n", 1));
                }
            };
            return Ok(Self::ok_output(disk));
        }

        if lower.contains("df -k") {
            if self.profile == MockProfile::TermuxAndroid {
                return Ok(Self::ok_output(concat!(
                    "Filesystem      1K-blocks     Used Available Use% Mounted on\n",
                    "/dev/block/dm-8 115343360 44040192  71303168  39% /data\n",
                )));
            }
        }

        if lower.contains("ss -tulpn") {
            return match self.profile {
                MockProfile::UbuntuX86 => Ok(Self::ok_output(concat!(
                    "Netid State  Recv-Q Send-Q Local Address:Port  Peer Address:PortProcess\n",
                    "tcp   LISTEN 0      128    0.0.0.0:22          0.0.0.0:*    users:((\"sshd\",pid=904,fd=3))\n",
                    "tcp   LISTEN 0      511    0.0.0.0:80          0.0.0.0:*    users:((\"nginx\",pid=1142,fd=6))\n",
                    "tcp   LISTEN 0      511    0.0.0.0:443         0.0.0.0:*    users:((\"nginx\",pid=1142,fd=7))\n",
                    "tcp   LISTEN 0      128    127.0.0.1:5432      0.0.0.0:*    users:((\"postgres\",pid=1288,fd=5))\n",
                ))),
                MockProfile::AaPanelLinux => Ok(Self::ok_output(concat!(
                    "Netid State  Recv-Q Send-Q Local Address:Port  Peer Address:PortProcess\n",
                    "tcp   LISTEN 0      128    0.0.0.0:22          0.0.0.0:*    users:((\"sshd\",pid=904,fd=3))\n",
                    "tcp   LISTEN 0      511    0.0.0.0:80          0.0.0.0:*    users:((\"nginx\",pid=1142,fd=6))\n",
                    "tcp   LISTEN 0      511    0.0.0.0:443         0.0.0.0:*    users:((\"nginx\",pid=1142,fd=7))\n",
                    "tcp   LISTEN 0      128    0.0.0.0:7800        0.0.0.0:*    users:((\"BT-Panel\",pid=2210,fd=4))\n",
                    "tcp   LISTEN 0      128    127.0.0.1:3306      0.0.0.0:*    users:((\"mariadbd\",pid=1300,fd=5))\n",
                ))),
                MockProfile::DebianArm64 => Ok(Self::ok_output(concat!(
                    "Netid State  Recv-Q Send-Q Local Address:Port  Peer Address:PortProcess\n",
                    "tcp   LISTEN 0      128    0.0.0.0:22          0.0.0.0:*    users:((\"sshd\",pid=812,fd=3))\n",
                    "tcp   LISTEN 0      4096   0.0.0.0:8080        0.0.0.0:*    users:((\"docker-proxy\",pid=1402,fd=4))\n",
                ))),
                MockProfile::TermuxAndroid => Ok(Self::err_output("ss: command not found\n", 127)),
            };
        }

        if lower.contains("crontab -l") && self.profile == MockProfile::TermuxAndroid {
            return Ok(Self::ok_output("0 4 * * * ~/backups/backup.sh # Gece yedek\n"));
        }

        // Kurulum / swap / hardening komutları detect_cmd eşleşmelerinden önce kontrol edilir;
        // ör. "apt-get install -y nginx" kurulum komutu olarak başarıyla tamamlanmalıdır.
        let is_install_or_system_cmd = [
            "apt-get",
            "pkg ",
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
            ("git", &["git"][..]),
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
    use crate::discovery::scanner::scan_server;
    use crate::termux::{fetch_termux_status, list_services};

    fn test_config(host: &str) -> SshConnectionConfig {
        SshConnectionConfig {
            host: host.to_string(),
            port: 22,
            username: "root".to_string(),
            server_type: ServerType::Auto,
            private_key_path: None,
            password: None,
            expected_host_key_fingerprint: None,
            sudo_password: None,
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
    async fn termux_profile_scans_meminfo_df_ports_status_and_services() {
        let mut transport = MockSshTransport::new();
        let cfg = SshConnectionConfig {
            host: "192.168.1.44".to_string(),
            port: 8022,
            username: "u0_a253".to_string(),
            server_type: ServerType::Auto,
            private_key_path: None,
            password: None,
            expected_host_key_fingerprint: None,
            sudo_password: None,
        };
        transport.connect(&cfg).await.expect("termux mock bağlanmalı");

        let inv = scan_server(&transport, "srv-termux", &[], ServerType::Auto)
            .await
            .expect("termux keşif başarılı olmalı");
        assert!(inv.is_termux);
        assert_eq!(inv.os_pretty_name, "Termux (Android 13 · POCO M3 Pro 5G)");
        assert_eq!(inv.android_version.as_deref(), Some("13"));
        assert_eq!(inv.device_model.as_deref(), Some("POCO M3 Pro 5G"));
        assert_eq!(inv.ram_total_mb, 5770);
        assert_eq!(inv.disk_total_gb, 110.0);
        assert!(inv.ports_unavailable);
        assert!(inv.listening_ports.is_empty());
        assert_eq!(
            inv.prefix_dir.as_deref(),
            Some("/data/data/com.termux/files/usr")
        );

        let status = fetch_termux_status(&transport)
            .await
            .expect("termux status alınmalı");
        assert!(status.is_termux);
        assert!(status.panel_detected);
        assert!(status.termux_services_available);
        assert_eq!(status.battery.unwrap().percentage, Some(82));
        assert_eq!(status.wifi.unwrap().ssid.as_deref(), Some("HomeNet-5G"));
        assert_eq!(status.wake_lock_likely_active, Some(true));

        let svcs = list_services(&transport)
            .await
            .expect("termux servisleri listelenmeli");
        assert!(svcs.installed);
        assert_eq!(svcs.services.len(), 7);
        assert!(svcs.services.iter().any(|s| s.name == "sshd" && s.state == "run"));
        assert!(svcs.services.iter().any(|s| s.name == "mysqld" && !s.autostart));
    }

    #[tokio::test]
    async fn exec_requires_active_connection() {
        let transport = MockSshTransport::new();
        let result = transport.exec("uname -m").await;
        assert!(matches!(result, Err(SshError::ConnectionFailed(_))));
    }
}
