use std::path::PathBuf;
use std::sync::atomic::{AtomicU32, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use async_trait::async_trait;
use russh::client::{self, Handle, Handler};
use russh::keys::key::PrivateKeyWithHashAlg;
use russh::keys::{load_secret_key, HashAlg, PrivateKey, PublicKey};
use russh::{ChannelMsg, Disconnect};
use tokio::net::TcpListener;
use tokio::sync::{watch, OnceCell};
use tokio::task::JoinHandle;

use super::sudo::{uses_sudo, wrap_with_password};
use super::transport::{
    CancelToken, CommandOutput, LineSink, OutputStream, SshConnectionConfig, SshError, SshTransport,
};

const PID_MARKER: &str = "__FORGESSH_PID__";
/// Sonlandırma sinyalinden sonra komutun kapanması için tanınan süre.
const KILL_GRACE: Duration = Duration::from_secs(10);

/// Sunucu SSH açık anahtarı için standart OpenSSH SHA-256 parmak izini (`SHA256:<base64>`) hesaplar.
pub(crate) fn compute_host_key_fingerprint(server_public_key: &PublicKey) -> String {
    server_public_key.fingerprint(HashAlg::Sha256).to_string()
}

/// TOFU (Trust On First Use) parmak izi doğrulaması yapar; sabitlenmiş değer varsa birebir eşleşme şarttır.
pub(crate) fn verify_host_key_fingerprint(
    expected: Option<&str>,
    observed: &str,
) -> Result<(), String> {
    if let Some(exp) = expected.map(str::trim).filter(|s| !s.is_empty()) {
        if exp != observed {
            // "Beklenen: ..., Gözlenen: ..." kalıbını arayüz ayrıştırır (src/lib/hostKey.ts).
            return Err(format!(
                "SSH sunucu anahtar parmak izi uyuşmuyor (olası MITM saldırısı veya sunucu yeniden kurulumu). Beklenen: {exp}, Gözlenen: {observed}. Bağlantı güvenlik nedeniyle reddedildi."
            ));
        }
    }
    Ok(())
}

#[derive(Debug, Default)]
pub(crate) struct HostKeyCheckState {
    pub observed_fingerprint: Option<String>,
    pub mismatch_error: Option<String>,
}

/// TOFU parmak izi doğrulaması uygulayan paylaşılan SSH istemci olay işleyicisi.
pub(crate) struct PinningClientHandler {
    expected_fingerprint: Option<String>,
    state: Arc<Mutex<HostKeyCheckState>>,
}

impl PinningClientHandler {
    pub(crate) fn new(
        expected_fingerprint: Option<String>,
        state: Arc<Mutex<HostKeyCheckState>>,
    ) -> Self {
        Self {
            expected_fingerprint,
            state,
        }
    }
}

#[async_trait]
impl Handler for PinningClientHandler {
    type Error = russh::Error;

    async fn check_server_key(
        &mut self,
        server_public_key: &PublicKey,
    ) -> Result<bool, Self::Error> {
        let observed = compute_host_key_fingerprint(server_public_key);
        let mut guard = self.state.lock().unwrap_or_else(|e| e.into_inner());
        guard.observed_fingerprint = Some(observed.clone());

        match verify_host_key_fingerprint(self.expected_fingerprint.as_deref(), &observed) {
            Ok(()) => Ok(true),
            Err(msg) => {
                guard.mismatch_error = Some(msg);
                Ok(false)
            }
        }
    }
}

/// Gerçek `russh` 0.49 tabanlı SSH aktarım katmanı.
pub struct RusshTransport {
    session: Option<Handle<PinningClientHandler>>,
    observed_fingerprint: Option<String>,
    sudo_password: Option<String>,
    sudo_rejection: OnceCell<Option<String>>,
}

impl Default for RusshTransport {
    fn default() -> Self {
        Self::new()
    }
}

impl RusshTransport {
    pub fn new() -> Self {
        Self {
            session: None,
            observed_fingerprint: None,
            sudo_password: None,
            sudo_rejection: OnceCell::new(),
        }
    }

    /// Komutu gerekiyorsa sudo parolasıyla hazırlar: çalıştırılacak metin ve standart girdi.
    async fn prepare(&self, command: &str) -> Result<(String, Vec<u8>), SshError> {
        let Some(password) = self
            .sudo_password
            .as_deref()
            .filter(|_| uses_sudo(command))
        else {
            return Ok((command.to_string(), Vec::new()));
        };
        let stdin = format!("{password}\n").into_bytes();
        // Hata durumunda sudo'nun son satırı saklanır: yanlış parola ile yetkisiz kullanıcı ayırt edilsin.
        let rejection = self
            .sudo_rejection
            .get_or_try_init(|| async {
                let check = wrap_with_password("sudo true", true);
                let mut output = Vec::new();
                let code = self
                    .run_raw(
                        &check,
                        &stdin,
                        &mut |_, chunk| output.extend_from_slice(chunk),
                        std::future::pending(),
                    )
                    .await?;
                let output = String::from_utf8_lossy(&output);
                let reason = output.lines().map(str::trim).rfind(|line| !line.is_empty());
                Ok::<_, SshError>((code != 0).then(|| reason.unwrap_or("neden bildirilmedi").to_string()))
            })
            .await?;
        if let Some(reason) = rejection {
            return Err(SshError::CommandFailed(format!(
                "Sudo kullanılamadı ({reason}). Parola yanlışsa Kasa sayfasından güncelleyin; kullanıcının sudo yetkisi yoksa yetkili bir kullanıcıyla bağlanın."
            )));
        }
        Ok((wrap_with_password(command, false), stdin))
    }

    /// Komutu yürütür; `stop` tamamlanırsa beklemeyi bırakıp `Cancelled` döner.
    async fn run_raw(
        &self,
        command: &str,
        stdin: &[u8],
        on_data: &mut (dyn FnMut(OutputStream, &[u8]) + Send),
        stop: impl std::future::Future<Output = ()> + Send,
    ) -> Result<i32, SshError> {
        let session = self
            .session
            .as_ref()
            .ok_or_else(|| SshError::CommandFailed("Aktif SSH oturumu yok".to_string()))?;

        let mut channel = session
            .channel_open_session()
            .await
            .map_err(|e| SshError::CommandFailed(e.to_string()))?;

        channel
            .exec(true, command)
            .await
            .map_err(|e| SshError::CommandFailed(e.to_string()))?;

        if !stdin.is_empty() {
            channel
                .data(stdin)
                .await
                .map_err(|e| SshError::CommandFailed(e.to_string()))?;
        }
        let _ = channel.eof().await;

        let mut exit_code: Option<i32> = None;
        tokio::pin!(stop);
        loop {
            let msg = tokio::select! {
                msg = channel.wait() => msg,
                _ = &mut stop => return Err(SshError::Cancelled),
            };
            match msg {
                Some(ChannelMsg::Data { data }) => on_data(OutputStream::Stdout, &data),
                Some(ChannelMsg::ExtendedData { data, ext: 1 }) => {
                    on_data(OutputStream::Stderr, &data)
                }
                Some(ChannelMsg::ExitStatus { exit_status }) => {
                    exit_code = Some(exit_status as i32);
                }
                Some(ChannelMsg::ExitSignal { .. }) => {
                    exit_code.get_or_insert(255);
                }
                Some(ChannelMsg::Close) | None => break,
                Some(_) => {}
            }
        }
        Ok(exit_code.unwrap_or(255))
    }

    /// Komutun süreç grubunu sonlandırır. sudo ile başlatılan süreçler root olduğundan sudo ile denenir.
    async fn kill_group(&self, pid: u32, signal: &str) {
        let kill = format!("kill -{signal} -- -{pid}");
        let _ = self.exec(&format!("sudo -n {kill} 2>/dev/null || {kill}")).await;
    }
}

/// Parça parça gelen çıktıyı satırlara böler; `\r` ile güncellenen ilerleme satırlarının son hali alınır.
#[derive(Default)]
struct LineBuffer(Vec<u8>);

impl LineBuffer {
    fn push(&mut self, data: &[u8], mut on_line: impl FnMut(&str)) {
        self.0.extend_from_slice(data);
        while let Some(end) = self.0.iter().position(|b| *b == b'\n') {
            let line: Vec<u8> = self.0.drain(..=end).collect();
            Self::emit(&line[..end], &mut on_line);
        }
    }

    fn finish(self, mut on_line: impl FnMut(&str)) {
        if !self.0.is_empty() {
            Self::emit(&self.0, &mut on_line);
        }
    }

    fn emit(line: &[u8], on_line: &mut impl FnMut(&str)) {
        let text = String::from_utf8_lossy(line);
        on_line(text.trim_end_matches('\r').rsplit('\r').next().unwrap_or(""));
    }
}

/// Yalnızca `127.0.0.1:0` loopback portuna bağlanan `direct-tcpip` SSH tüneli.
pub struct SshLocalTunnel {
    local_port: u16,
    observed_fingerprint: Option<String>,
    shutdown_tx: Option<watch::Sender<bool>>,
    accept_task: Option<JoinHandle<()>>,
    session: Option<Arc<Handle<PinningClientHandler>>>,
}

impl SshLocalTunnel {
    /// Yerel loopback portunu döner (`http(s)://127.0.0.1:<local_port>`).
    pub fn local_port(&self) -> u16 {
        self.local_port
    }

    /// Tünel el sıkışması sırasında gözlemlenen sunucu anahtar parmak izini döner.
    pub fn observed_host_key_fingerprint(&self) -> Option<&str> {
        self.observed_fingerprint.as_deref()
    }

    /// Tünel dinleyicisini ve SSH oturumunu düzgün biçimde kapatır.
    pub async fn close(mut self) {
        if let Some(tx) = self.shutdown_tx.take() {
            let _ = tx.send(true);
        }
        if let Some(task) = self.accept_task.take() {
            task.abort();
            let _ = task.await;
        }
        if let Some(session) = self.session.take() {
            let _ = session
                .disconnect(Disconnect::ByApplication, "", "tr")
                .await;
        }
    }
}

impl Drop for SshLocalTunnel {
    fn drop(&mut self) {
        if let Some(tx) = self.shutdown_tx.take() {
            let _ = tx.send(true);
        }
        if let Some(task) = self.accept_task.take() {
            task.abort();
        }
        if let Some(session) = self.session.take() {
            if let Ok(rt) = tokio::runtime::Handle::try_current() {
                rt.spawn(async move {
                    let _ = session
                        .disconnect(Disconnect::ByApplication, "", "tr")
                        .await;
                });
            }
        }
    }
}

/// SSH üzerinden uzak loopback servisine (`remote_host:remote_port`) şifreli `direct-tcpip` tüneli açar.
pub async fn open_local_tcp_tunnel(
    config: &SshConnectionConfig,
    remote_host: &str,
    remote_port: u16,
) -> Result<SshLocalTunnel, String> {
    let target_host = remote_host.trim();
    if target_host.is_empty() {
        return Err("Tünel hedef adresi boş olamaz.".to_string());
    }
    if remote_port == 0 {
        return Err("Tünel hedef portu geçersiz (0).".to_string());
    }

    let (session, observed_fingerprint) = connect_and_authenticate_russh(config)
        .await
        .map_err(|e| e.to_string())?;
    let session = Arc::new(session);

    let listener = TcpListener::bind(("127.0.0.1", 0))
        .await
        .map_err(|e| format!("Yerel loopback tünel portu açılamadı: {e}"))?;
    let local_port = listener
        .local_addr()
        .map_err(|e| format!("Yerel tünel adresi okunamadı: {e}"))?
        .port();

    let (shutdown_tx, mut shutdown_rx) = watch::channel(false);
    let session_for_loop = Arc::clone(&session);
    let target_host_owned = target_host.to_string();

    let accept_task = tokio::spawn(async move {
        loop {
            tokio::select! {
                changed = shutdown_rx.changed() => {
                    if changed.is_err() || *shutdown_rx.borrow() {
                        break;
                    }
                }
                accepted = listener.accept() => {
                    let Ok((mut tcp_stream, peer_addr)) = accepted else {
                        break;
                    };
                    let session_conn = Arc::clone(&session_for_loop);
                    let host_conn = target_host_owned.clone();
                    let originator_ip = peer_addr.ip().to_string();
                    let originator_port = peer_addr.port() as u32;

                    tokio::spawn(async move {
                        let Ok(channel) = session_conn
                            .channel_open_direct_tcpip(
                                host_conn,
                                remote_port as u32,
                                originator_ip,
                                originator_port,
                            )
                            .await
                        else {
                            return;
                        };
                        let mut ssh_stream = channel.into_stream();
                        let _ = tokio::io::copy_bidirectional(&mut tcp_stream, &mut ssh_stream).await;
                    });
                }
            }
        }
    });

    Ok(SshLocalTunnel {
        local_port,
        observed_fingerprint,
        shutdown_tx: Some(shutdown_tx),
        accept_task: Some(accept_task),
        session: Some(session),
    })
}

/// macOS, Yerel Ağ izni olmayan uygulamanın LAN bağlantısını EHOSTUNREACH (os error 65) ile keser;
/// ham hata yanıltıcı olduğundan izni nereden açacağını söyleyen bir ipucu eklenir.
fn with_local_network_hint(message: String) -> String {
    if cfg!(target_os = "macos") && message.contains("os error 65") {
        format!(
            "{message} — macOS Yerel Ağ izni engelliyor olabilir: Sistem Ayarları → Gizlilik ve Güvenlik → Yerel Ağ bölümünde ForgeSSH'yi kapatıp açın ve uygulamayı yeniden başlatın."
        )
    } else {
        message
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
    session: &mut Handle<PinningClientHandler>,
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

/// TOFU anahtar sabitleme ve kimlik doğrulama ile paylaşılan `russh` bağlantısı kurar.
pub(crate) async fn connect_and_authenticate_russh(
    config: &SshConnectionConfig,
) -> Result<(Handle<PinningClientHandler>, Option<String>), SshError> {
    let client_config = Arc::new(client::Config {
        keepalive_interval: Some(Duration::from_secs(30)),
        ..Default::default()
    });

    let host_key_state = Arc::new(Mutex::new(HostKeyCheckState::default()));
    let handler = PinningClientHandler::new(
        config.expected_host_key_fingerprint.clone(),
        Arc::clone(&host_key_state),
    );

    let connect_result = tokio::time::timeout(
        Duration::from_secs(15),
        client::connect(client_config, (config.host.as_str(), config.port), handler),
    )
    .await;

    let mut session = match connect_result {
        Err(_) => return Err(SshError::Timeout),
        Ok(Err(err)) => {
            let mismatch = host_key_state
                .lock()
                .unwrap_or_else(|e| e.into_inner())
                .mismatch_error
                .take();
            if let Some(msg) = mismatch {
                return Err(SshError::ConnectionFailed(msg));
            }
            return Err(SshError::ConnectionFailed(with_local_network_hint(err.to_string())));
        }
        Ok(Ok(session)) => session,
    };

    let (observed_fingerprint, mismatch_error) = {
        let mut guard = host_key_state.lock().unwrap_or_else(|e| e.into_inner());
        (
            guard.observed_fingerprint.clone(),
            guard.mismatch_error.take(),
        )
    };
    if let Some(msg) = mismatch_error {
        let _ = session
            .disconnect(Disconnect::ByApplication, "", "tr")
            .await;
        return Err(SshError::ConnectionFailed(msg));
    }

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

    Ok((session, observed_fingerprint))
}

#[async_trait]
impl SshTransport for RusshTransport {
    async fn connect(&mut self, config: &SshConnectionConfig) -> Result<(), SshError> {
        if let Some(old_session) = self.session.take() {
            let _ = old_session
                .disconnect(Disconnect::ByApplication, "", "tr")
                .await;
        }
        self.observed_fingerprint = None;

        let (session, observed_fingerprint) = connect_and_authenticate_russh(config).await?;
        self.observed_fingerprint = observed_fingerprint;
        self.session = Some(session);
        self.sudo_password = config.sudo_password.clone();
        self.sudo_rejection = OnceCell::new();
        Ok(())
    }

    async fn exec(&self, command: &str) -> Result<CommandOutput, SshError> {
        let (command, stdin) = self.prepare(command).await?;
        let mut stdout = Vec::new();
        let mut stderr = Vec::new();
        let exit_code = self
            .run_raw(
                &command,
                &stdin,
                &mut |stream, data| match stream {
                    OutputStream::Stdout => stdout.extend_from_slice(data),
                    OutputStream::Stderr => stderr.extend_from_slice(data),
                },
                std::future::pending(),
            )
            .await?;

        Ok(CommandOutput {
            stdout: String::from_utf8_lossy(&stdout).into_owned(),
            stderr: String::from_utf8_lossy(&stderr).into_owned(),
            exit_code,
        })
    }

    async fn exec_streaming(
        &self,
        command: &str,
        on_line: &mut LineSink<'_>,
        cancel: &CancelToken,
    ) -> Result<i32, SshError> {
        let (command, stdin) = self.prepare(command).await?;
        // sshd her komutu kendi oturumunda başlatır; kabuğun PID'i aynı zamanda süreç grubudur.
        let command = format!("printf '{PID_MARKER}%s\\n' \"$$\"\n{command}");
        let pid = AtomicU32::new(0);
        let mut stdout = LineBuffer::default();
        let mut stderr = LineBuffer::default();

        let stop = async {
            cancel.wait_for_now().await;
            for signal in ["TERM", "KILL"] {
                let pid = pid.load(Ordering::Relaxed);
                if pid > 1 {
                    self.kill_group(pid, signal).await;
                }
                tokio::time::sleep(KILL_GRACE).await;
            }
        };
        let result = self
            .run_raw(
                &command,
                &stdin,
                &mut |stream, data| match stream {
                    OutputStream::Stdout => stdout.push(data, |line| {
                        match line.strip_prefix(PID_MARKER) {
                            Some(value) => pid.store(value.parse().unwrap_or(0), Ordering::Relaxed),
                            None => on_line(stream, line),
                        }
                    }),
                    OutputStream::Stderr => stderr.push(data, |line| on_line(stream, line)),
                },
                stop,
            )
            .await;
        stdout.finish(|line| on_line(OutputStream::Stdout, line));
        stderr.finish(|line| on_line(OutputStream::Stderr, line));

        if cancel.is_now() {
            return Err(SshError::Cancelled);
        }
        result
    }

    async fn disconnect(&mut self) -> Result<(), SshError> {
        self.observed_fingerprint = None;
        if let Some(session) = self.session.take() {
            session
                .disconnect(Disconnect::ByApplication, "", "tr")
                .await
                .map_err(|e| SshError::ConnectionFailed(e.to_string()))?;
        }
        Ok(())
    }

    fn is_connected(&self) -> bool {
        self.session.is_some()
    }

    fn observed_host_key_fingerprint(&self) -> Option<String> {
        self.observed_fingerprint.clone()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn line_buffer_splits_chunks_and_keeps_last_progress_state() {
        let mut lines = Vec::new();
        let mut buffer = LineBuffer::default();
        buffer.push("bir\niş".as_bytes(), |l| lines.push(l.to_string()));
        assert_eq!(lines, ["bir"]);
        buffer.push(b" bitti\r\n10%\r55%\r100%\nson", |l| lines.push(l.to_string()));
        buffer.finish(|l| lines.push(l.to_string()));
        assert_eq!(lines, ["bir", "iş bitti", "100%", "son"]);
    }

    #[test]
    fn local_network_hint_only_for_ehostunreach_on_macos() {
        let hinted = with_local_network_hint("No route to host (os error 65)".to_string());
        assert_eq!(hinted.contains("Yerel Ağ"), cfg!(target_os = "macos"));

        let other = "Connection refused (os error 61)".to_string();
        assert_eq!(with_local_network_hint(other.clone()), other);
    }

    #[test]
    fn tofu_fingerprint_verification_accepts_first_and_match_rejects_mismatch() {
        let observed = "SHA256:Nh0Me49Zh9fDw/VYUfq43IJmI1T+XrjiYONPND8GzaM";
        assert!(verify_host_key_fingerprint(None, observed).is_ok());
        assert!(verify_host_key_fingerprint(Some(""), observed).is_ok());
        assert!(verify_host_key_fingerprint(Some(observed), observed).is_ok());

        let err = verify_host_key_fingerprint(
            Some("SHA256:0000000000000000000000000000000000000000000"),
            observed,
        )
        .expect_err("uyuşmayan parmak izi reddedilmeli");
        assert!(err.contains("MITM"));
        assert!(err.contains("Beklenen:"));
        assert!(err.contains("Gözlenen:"));
    }
}
