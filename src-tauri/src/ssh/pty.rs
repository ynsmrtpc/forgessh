use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::Arc;
use std::time::Duration;

use async_trait::async_trait;
use russh::client::{self, Handle, Handler};
use russh::keys::key::PrivateKeyWithHashAlg;
use russh::keys::{load_secret_key, HashAlg, PrivateKey, PublicKey};
use russh::{ChannelMsg, Disconnect};
use tokio::sync::{mpsc, Mutex};
use uuid::Uuid;

use super::mock::is_termux_mock_config;
use super::transport::{SshConnectionConfig, SshError};

/// PTY kontrol komutları (boyut değiştirme ve kapatma).
enum PtyControl {
    Resize { cols: u32, rows: u32 },
    Close,
}

/// Aktif bir PTY oturumunun kontrol ve girdi kanalları.
struct PtySessionHandle {
    input_tx: mpsc::UnboundedSender<String>,
    control_tx: mpsc::UnboundedSender<PtyControl>,
}

/// Canlı interaktif PTY oturumlarını (gerçek russh ve sanal mock) yönetir.
pub struct PtyManager {
    sessions: Arc<Mutex<HashMap<String, PtySessionHandle>>>,
}

impl Default for PtyManager {
    fn default() -> Self {
        Self::new()
    }
}

impl PtyManager {
    /// Yeni bir PTY oturum yöneticisi oluşturur.
    pub fn new() -> Self {
        Self {
            sessions: Arc::new(Mutex::new(HashMap::new())),
        }
    }

    /// Yeni bir interaktif PTY oturumu başlatır ve benzersiz oturum kimliğini döndürür.
    pub async fn open_session<F>(
        &self,
        config: &SshConnectionConfig,
        mock_mode: bool,
        cols: u32,
        rows: u32,
        on_output: F,
    ) -> Result<String, SshError>
    where
        F: Fn(String) + Send + Sync + 'static,
    {
        let session_id = Uuid::new_v4().to_string();
        let (input_tx, input_rx) = mpsc::unbounded_channel::<String>();
        let (control_tx, control_rx) = mpsc::unbounded_channel::<PtyControl>();
        let output_cb: Arc<dyn Fn(String) + Send + Sync> = Arc::new(on_output);

        if mock_mode {
            let is_termux = is_termux_mock_config(config);
            let username = if config.username.trim().is_empty() {
                if is_termux {
                    "u0_a253".to_string()
                } else {
                    "root".to_string()
                }
            } else {
                config.username.trim().to_string()
            };
            let host = if config.host.trim().is_empty() {
                if is_termux {
                    "poco-m3-pro".to_string()
                } else {
                    "prod-eu-01".to_string()
                }
            } else {
                config.host.trim().to_string()
            };

            let sessions_ref = Arc::clone(&self.sessions);
            let sid = session_id.clone();

            {
                let mut guard = self.sessions.lock().await;
                guard.insert(
                    session_id.clone(),
                    PtySessionHandle {
                        input_tx,
                        control_tx,
                    },
                );
            }

            tokio::spawn(async move {
                run_mock_shell(
                    sid.clone(),
                    username,
                    host,
                    is_termux,
                    cols.max(1),
                    rows.max(1),
                    input_rx,
                    control_rx,
                    output_cb,
                )
                .await;
                sessions_ref.lock().await.remove(&sid);
            });

            return Ok(session_id);
        }

        let (session, mut channel) = open_russh_pty(config, cols.max(1), rows.max(1)).await?;

        {
            let mut guard = self.sessions.lock().await;
            guard.insert(
                session_id.clone(),
                PtySessionHandle {
                    input_tx,
                    control_tx,
                },
            );
        }

        let sessions_ref = Arc::clone(&self.sessions);
        let sid = session_id.clone();

        tokio::spawn(async move {
            let mut input_rx = input_rx;
            let mut control_rx = control_rx;

            loop {
                tokio::select! {
                    maybe_input = input_rx.recv() => {
                        match maybe_input {
                            Some(data) => {
                                if channel.data(data.as_bytes()).await.is_err() {
                                    break;
                                }
                            }
                            None => break,
                        }
                    }
                    maybe_ctrl = control_rx.recv() => {
                        match maybe_ctrl {
                            Some(PtyControl::Resize { cols, rows }) => {
                                let _ = channel.window_change(cols.max(1), rows.max(1), 0, 0).await;
                            }
                            Some(PtyControl::Close) | None => {
                                let _ = channel.eof().await;
                                let _ = channel.close().await;
                                break;
                            }
                        }
                    }
                    maybe_msg = channel.wait() => {
                        match maybe_msg {
                            Some(ChannelMsg::Data { data }) => {
                                let text = String::from_utf8_lossy(&data).into_owned();
                                output_cb(text);
                            }
                            Some(ChannelMsg::ExtendedData { data, .. }) => {
                                let text = String::from_utf8_lossy(&data).into_owned();
                                output_cb(text);
                            }
                            Some(ChannelMsg::Eof) | Some(ChannelMsg::Close) | None => {
                                break;
                            }
                            _ => {}
                        }
                    }
                }
            }

            let _ = session
                .disconnect(Disconnect::ByApplication, "", "tr")
                .await;
            sessions_ref.lock().await.remove(&sid);
        });

        Ok(session_id)
    }

    /// Aktif PTY oturumuna klavye/komut verisi yazar.
    pub async fn write(&self, session_id: &str, data: &str) -> Result<(), SshError> {
        let tx = {
            let guard = self.sessions.lock().await;
            guard
                .get(session_id)
                .map(|h| h.input_tx.clone())
                .ok_or_else(|| {
                    SshError::CommandFailed(format!("PTY oturumu bulunamadı: {session_id}"))
                })?
        };

        tx.send(data.to_string()).map_err(|_| {
            SshError::CommandFailed(format!("PTY oturumu kapalı: {session_id}"))
        })
    }

    /// Aktif PTY oturumunun terminal pencere boyutunu günceller.
    pub async fn resize(&self, session_id: &str, cols: u32, rows: u32) -> Result<(), SshError> {
        let tx = {
            let guard = self.sessions.lock().await;
            guard
                .get(session_id)
                .map(|h| h.control_tx.clone())
                .ok_or_else(|| {
                    SshError::CommandFailed(format!("PTY oturumu bulunamadı: {session_id}"))
                })?
        };

        tx.send(PtyControl::Resize { cols, rows }).map_err(|_| {
            SshError::CommandFailed(format!("PTY oturumu kapalı: {session_id}"))
        })
    }

    /// Aktif PTY oturumunu sonlandırır ve kaynakları serbest bırakır.
    pub async fn close(&self, session_id: &str) -> Result<(), SshError> {
        let handle = {
            let mut guard = self.sessions.lock().await;
            guard.remove(session_id)
        }
        .ok_or_else(|| {
            SshError::CommandFailed(format!("PTY oturumu bulunamadı: {session_id}"))
        })?;

        let _ = handle.control_tx.send(PtyControl::Close);
        Ok(())
    }
}

struct PtyClientHandler;

#[async_trait]
impl Handler for PtyClientHandler {
    type Error = russh::Error;

    async fn check_server_key(
        &mut self,
        _server_public_key: &PublicKey,
    ) -> Result<bool, Self::Error> {
        Ok(true)
    }
}

fn expand_tilde(path: &str) -> PathBuf {
    if let Some(stripped) = path.strip_prefix("~/") {
        if let Some(home) = dirs::home_dir() {
            return home.join(stripped);
        }
    }
    PathBuf::from(path)
}

async fn authenticate_with_key(
    session: &mut Handle<PtyClientHandler>,
    username: &str,
    key: Arc<PrivateKey>,
) -> Result<bool, SshError> {
    let hash_candidates: &[Option<HashAlg>] = if key.algorithm().is_rsa() {
        &[Some(HashAlg::Sha256), Some(HashAlg::Sha512), None]
    } else {
        &[None]
    };

    for &hash_alg in hash_candidates {
        let key_with_hash = PrivateKeyWithHashAlg::new(Arc::clone(&key), hash_alg)
            .map_err(|e| SshError::AuthFailed(format!("Anahtar algoritması hazırlanamadı: {e}")))?;

        let authenticated = session
            .authenticate_publickey(username, key_with_hash)
            .await
            .map_err(|e| SshError::AuthFailed(e.to_string()))?;

        if authenticated {
            return Ok(true);
        }
    }

    Ok(false)
}

async fn open_russh_pty(
    config: &SshConnectionConfig,
    cols: u32,
    rows: u32,
) -> Result<(Handle<PtyClientHandler>, russh::Channel<client::Msg>), SshError> {
    let client_config = Arc::new(client::Config {
        keepalive_interval: Some(Duration::from_secs(30)),
        ..Default::default()
    });

    let mut session = tokio::time::timeout(
        Duration::from_secs(15),
        client::connect(
            client_config,
            (config.host.as_str(), config.port),
            PtyClientHandler,
        ),
    )
    .await
    .map_err(|_| SshError::Timeout)?
    .map_err(|e| SshError::ConnectionFailed(e.to_string()))?;

    let authenticated = match config
        .private_key_path
        .as_deref()
        .map(str::trim)
        .filter(|p| !p.is_empty())
    {
        Some(key_path) => {
            let resolved_path = expand_tilde(key_path);
            let private_key =
                load_secret_key(&resolved_path, config.password.as_deref()).map_err(|e| {
                    SshError::AuthFailed(format!("Özel anahtar yüklenemedi: {e}"))
                })?;
            authenticate_with_key(&mut session, &config.username, Arc::new(private_key)).await?
        }
        None => {
            let password = config.password.as_deref().ok_or_else(|| {
                SshError::AuthFailed("Parola veya özel anahtar belirtilmedi".to_string())
            })?;
            session
                .authenticate_password(&config.username, password)
                .await
                .map_err(|e| SshError::AuthFailed(e.to_string()))?
        }
    };

    if !authenticated {
        let _ = session
            .disconnect(Disconnect::ByApplication, "", "tr")
            .await;
        return Err(SshError::AuthFailed(
            "Kimlik doğrulama sunucu tarafından reddedildi".to_string(),
        ));
    }

    let channel = session
        .channel_open_session()
        .await
        .map_err(|e| SshError::CommandFailed(format!("PTY kanalı açılamadı: {e}")))?;

    channel
        .request_pty(true, "xterm-256color", cols, rows, 0, 0, &[])
        .await
        .map_err(|e| SshError::CommandFailed(format!("PTY isteği başarısız: {e}")))?;

    channel
        .request_shell(true)
        .await
        .map_err(|e| SshError::CommandFailed(format!("Kabuk başlatılamadı: {e}")))?;

    Ok((session, channel))
}

fn format_prompt(username: &str, host: &str, is_termux: bool) -> String {
    let symbol = if is_termux { "$" } else { "#" };
    format!("\x1b[1;32m{username}@{host}\x1b[0m:\x1b[1;34m~\x1b[0m{symbol} ")
}

#[allow(clippy::too_many_arguments)]
async fn run_mock_shell(
    _session_id: String,
    username: String,
    host: String,
    is_termux: bool,
    mut cols: u32,
    mut rows: u32,
    mut input_rx: mpsc::UnboundedReceiver<String>,
    mut control_rx: mpsc::UnboundedReceiver<PtyControl>,
    output_cb: Arc<dyn Fn(String) + Send + Sync>,
) {
    let prompt = format_prompt(&username, &host, is_termux);

    let motd = if is_termux {
        format!(
            "\x1b[1;37mWelcome to Termux 0.118.1 — Android 13 (aarch64 · POCO M3 Pro 5G)\x1b[0m\r\n\
             \x1b[38;5;244m * ForgeSSH Termux Sanal Kabuk ({cols}x{rows})\x1b[0m\r\n\
             \x1b[38;5;244m * PREFIX=/data/data/com.termux/files/usr · Kullanılabilir komutlar: 'help'\x1b[0m\r\n\r\n{prompt}"
        )
    } else {
        format!(
            "\x1b[1;37mWelcome to Ubuntu 24.04.1 LTS (GNU/Linux 6.8.0-45-generic x86_64)\x1b[0m\r\n\
             \x1b[38;5;244m * ForgeSSH Etkileşimli Sanal Kabuk ({cols}x{rows})\x1b[0m\r\n\
             \x1b[38;5;244m * Kullanılabilir komutlar için 'help' yazın.\x1b[0m\r\n\r\n{prompt}"
        )
    };
    output_cb(motd);

    let mut line_buf = String::new();
    let mut in_escape = false;
    let mut last_was_cr = false;

    loop {
        tokio::select! {
            maybe_input = input_rx.recv() => {
                let Some(chunk) = maybe_input else {
                    break;
                };

                let mut should_exit = false;
                for ch in chunk.chars() {
                    if in_escape {
                        if ch.is_ascii_alphabetic() || ch == '~' {
                            in_escape = false;
                        }
                        continue;
                    }

                    match ch {
                        '\x1b' => {
                            in_escape = true;
                            last_was_cr = false;
                        }
                        '\r' => {
                            last_was_cr = true;
                            output_cb("\r\n".to_string());
                            let cmd = line_buf.trim().to_string();
                            line_buf.clear();
                            if execute_mock_command(&cmd, &username, &host, is_termux, cols, rows, &output_cb) {
                                should_exit = true;
                                break;
                            }
                            output_cb(prompt.clone());
                        }
                        '\n' => {
                            if last_was_cr {
                                last_was_cr = false;
                                continue;
                            }
                            output_cb("\r\n".to_string());
                            let cmd = line_buf.trim().to_string();
                            line_buf.clear();
                            if execute_mock_command(&cmd, &username, &host, is_termux, cols, rows, &output_cb) {
                                should_exit = true;
                                break;
                            }
                            output_cb(prompt.clone());
                        }
                        '\x7f' | '\x08' => {
                            last_was_cr = false;
                            if line_buf.pop().is_some() {
                                output_cb("\x08 \x08".to_string());
                            }
                        }
                        '\x03' => {
                            last_was_cr = false;
                            line_buf.clear();
                            output_cb(format!("^C\r\n{prompt}"));
                        }
                        '\x04' => {
                            last_was_cr = false;
                            if line_buf.is_empty() {
                                output_cb("logout\r\n".to_string());
                                should_exit = true;
                                break;
                            }
                        }
                        '\x0c' => {
                            last_was_cr = false;
                            output_cb(format!("\x1b[2J\x1b[H{prompt}{line_buf}"));
                        }
                        c if !c.is_control() => {
                            last_was_cr = false;
                            line_buf.push(c);
                            output_cb(c.to_string());
                        }
                        _ => {
                            last_was_cr = false;
                        }
                    }
                }

                if should_exit {
                    break;
                }
            }
            maybe_ctrl = control_rx.recv() => {
                match maybe_ctrl {
                    Some(PtyControl::Resize { cols: c, rows: r }) => {
                        cols = c.max(1);
                        rows = r.max(1);
                    }
                    Some(PtyControl::Close) | None => {
                        break;
                    }
                }
            }
        }
    }
}

/// Sanal kabuk komutunu yürütür; oturum kapatılacaksa `true` döndürür.
fn execute_mock_command(
    cmd: &str,
    username: &str,
    host: &str,
    is_termux: bool,
    cols: u32,
    rows: u32,
    output_cb: &Arc<dyn Fn(String) + Send + Sync>,
) -> bool {
    if cmd.is_empty() {
        return false;
    }

    if is_termux {
        match cmd {
            "exit" | "logout" => {
                output_cb("logout\r\n".to_string());
                return true;
            }
            "clear" => {
                output_cb("\x1b[2J\x1b[H".to_string());
            }
            "whoami" => output_cb(format!("{username}\r\n")),
            "hostname" => output_cb(format!("{host}\r\n")),
            "pwd" => output_cb("/data/data/com.termux/files/home\r\n".to_string()),
            "id" => output_cb(format!(
                "uid=10253({username}) gid=10253({username}) groups=10253({username})\r\n"
            )),
            "uname -a" | "uname" => output_cb(format!(
                "Linux {host} 4.14.186-perf+ #1 SMP PREEMPT aarch64 Android\r\n"
            )),
            "termux-battery-status" => output_cb(
                "{\r\n  \"percentage\": 82,\r\n  \"status\": \"CHARGING\",\r\n  \"temperature\": 31.4\r\n}\r\n"
                    .to_string(),
            ),
            "sv status $PREFIX/var/service/*" | "sv status" => output_cb(
                "run: sshd: (pid 10112) 86420s\r\nrun: nginx: (pid 11420) 41250s\r\nrun: php-fpm: (pid 11488) 41240s\r\ndown: mysqld: 3600s, normally up\r\nrun: ttyd: (pid 12004) 19820s\r\ndown: tailscaled: 900s, normally up\r\nrun: durum: (pid 12550) 8420s\r\n"
                    .to_string(),
            ),
            "ls" | "ls -la" | "ls -l" | "ls ~/sites" => output_cb(
                ".  ..  .ssh  .nginx  backups  panel  sites  storage  www\r\n".to_string(),
            ),
            "help" => output_cb(
                "\x1b[1mForgeSSH Termux Sanal PTY Komutları:\x1b[0m\r\n\
                 uname -a               Android çekirdek bilgisi\r\n\
                 whoami / id / pwd      Termux kullanıcı ve ev dizini\r\n\
                 sv status              Runit servis durumları\r\n\
                 termux-battery-status  Pil durumu JSON çıktısı\r\n\
                 ls / ls ~/sites        Dizin içeriği\r\n\
                 clear / exit           Ekranı temizle / oturumu kapat\r\n"
                    .to_string(),
            ),
            _ if cmd.starts_with("echo ") => {
                let msg = &cmd[5..];
                output_cb(format!("{msg}\r\n"));
            }
            _ => {
                let bin = cmd.split_whitespace().next().unwrap_or(cmd);
                output_cb(format!(
                    "\x1b[31mbash: {bin}: komut bulunamadı\x1b[0m (termux {cols}x{rows}, yardım için 'help')\r\n"
                ));
            }
        }
        return false;
    }

    match cmd {
        "exit" | "logout" => {
            output_cb("logout\r\n".to_string());
            return true;
        }
        "clear" => {
            output_cb("\x1b[2J\x1b[H".to_string());
        }
        "whoami" => {
            output_cb(format!("{username}\r\n"));
        }
        "hostname" => {
            output_cb(format!("{host}\r\n"));
        }
        "pwd" => {
            output_cb("/root\r\n".to_string());
        }
        "id" => {
            output_cb(format!("uid=0({username}) gid=0({username}) groups=0({username})\r\n"));
        }
        "uname -a" | "uname" => {
            output_cb(format!(
                "Linux {host} 6.8.0-45-generic #45-Ubuntu SMP PREEMPT_DYNAMIC x86_64 GNU/Linux\r\n"
            ));
        }
        "uptime" => {
            output_cb(
                " 18:42:11 up 42 days,  7:19,  1 user,  load average: 0.34, 0.41, 0.38\r\n"
                    .to_string(),
            );
        }
        "free -m" | "free" => {
            output_cb(
                "\x1b[1m               total        used        free      shared  buff/cache   available\x1b[0m\r\n\
                 Mem:            7964        2184        3120          96        2660        5412\r\n\
                 Swap:           2048           0        2048\r\n"
                    .to_string(),
            );
        }
        "df -h" | "df" => {
            output_cb(
                "\x1b[1mFilesystem      Size  Used Avail Use% Mounted on\x1b[0m\r\n\
                 tmpfs           797M  1.8M  795M   1% /run\r\n\
                 /dev/vda1        78G   24G   51G  32% /\r\n\
                 tmpfs           3.9G     0  3.9G   0% /dev/shm\r\n\
                 /dev/vda15      105M  6.1M   99M   6% /boot/efi\r\n"
                    .to_string(),
            );
        }
        "docker ps" => {
            output_cb(
                "\x1b[1mCONTAINER ID   IMAGE                  COMMAND                  CREATED        STATUS        PORTS                                         NAMES\x1b[0m\r\n\
                 a4c91e02b81f   postgres:16-alpine     \"docker-entrypoint.s…\"   12 days ago    Up 12 days    127.0.0.1:5432->5432/tcp                      pg-primary\r\n\
                 7f103d44c92a   redis:7-alpine         \"docker-entrypoint.s…\"   12 days ago    Up 12 days    127.0.0.1:6379->6379/tcp                      redis-cache\r\n\
                 3e88b2109fa1   caddy:2.8-alpine       \"caddy run --config …\"   5 days ago     Up 5 days     0.0.0.0:80->80/tcp, 0.0.0.0:443->443/tcp      edge-proxy\r\n"
                    .to_string(),
            );
        }
        "ss -tulpn" => {
            output_cb(
                "\x1b[1mNetid  State   Recv-Q  Send-Q   Local Address:Port    Peer Address:Port  Process\x1b[0m\r\n\
                 tcp    LISTEN  0       128            0.0.0.0:22           0.0.0.0:*      users:((\"sshd\",pid=912,fd=3))\r\n\
                 tcp    LISTEN  0       4096           0.0.0.0:80           0.0.0.0:*      users:((\"caddy\",pid=1482,fd=6))\r\n\
                 tcp    LISTEN  0       4096           0.0.0.0:443          0.0.0.0:*      users:((\"caddy\",pid=1482,fd=7))\r\n\
                 tcp    LISTEN  0       511          127.0.0.1:5432         0.0.0.0:*      users:((\"postgres\",pid=1205,fd=5))\r\n\
                 tcp    LISTEN  0       511          127.0.0.1:6379         0.0.0.0:*      users:((\"redis-server\",pid=1311,fd=6))\r\n"
                    .to_string(),
            );
        }
        "ls" | "ls -la" | "ls -l" => {
            output_cb(
                "\x1b[1;34m.\x1b[0m  \x1b[1;34m..\x1b[0m  \x1b[1;34m.ssh\x1b[0m  \x1b[1;34mbackups\x1b[0m  \x1b[1;32mdeploy.sh\x1b[0m  docker-compose.yml  nginx.conf\r\n"
                    .to_string(),
            );
        }
        "help" => {
            output_cb(
                "\x1b[1mForgeSSH Sanal PTY Kabuk Komutları:\x1b[0m\r\n\
                 \x1b[33muname -a\x1b[0m    Çekirdek ve sistem bilgisi\r\n\
                 \x1b[33mwhoami\x1b[0m      Aktif kullanıcı\r\n\
                 \x1b[33muptime\x1b[0m      Çalışma süresi ve yük ortalaması\r\n\
                 \x1b[33mfree -m\x1b[0m     Bellek kullanımı (MB)\r\n\
                 \x1b[33mdf -h\x1b[0m       Disk doluluk durumu\r\n\
                 \x1b[33mdocker ps\x1b[0m   Çalışan konteynerler\r\n\
                 \x1b[33mss -tulpn\x1b[0m   Dinlenen TCP/UDP portları\r\n\
                 \x1b[33mls\x1b[0m          Dizin içeriği\r\n\
                 \x1b[33mclear\x1b[0m       Ekranı temizle\r\n\
                 \x1b[33mexit\x1b[0m        Oturumu kapat\r\n"
                    .to_string(),
            );
        }
        _ if cmd.starts_with("echo ") => {
            let msg = &cmd[5..];
            output_cb(format!("{msg}\r\n"));
        }
        _ => {
            let bin = cmd.split_whitespace().next().unwrap_or(cmd);
            output_cb(format!(
                "\x1b[31mbash: {bin}: komut bulunamadı\x1b[0m (terminal: {cols}x{rows}, yardım için 'help')\r\n"
            ));
        }
    }

    false
}
