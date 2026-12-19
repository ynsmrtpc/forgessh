use std::path::PathBuf;
use std::sync::{Arc, Mutex};
use std::time::Duration;

use async_trait::async_trait;
use russh::client::{self, Handle, Handler};
use russh::keys::key::PrivateKeyWithHashAlg;
use russh::keys::{load_secret_key, HashAlg, PrivateKey, PublicKey};
use russh::{ChannelMsg, Disconnect};
use tokio::net::TcpListener;
use tokio::sync::watch;
use tokio::task::JoinHandle;

use super::transport::{CommandOutput, SshConnectionConfig, SshError, SshTransport};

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
        }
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
        Ok(())
    }

    async fn exec(&self, command: &str) -> Result<CommandOutput, SshError> {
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

        let _ = channel.eof().await;

        let mut stdout_bytes = Vec::new();
        let mut stderr_bytes = Vec::new();
        let mut exit_code: Option<i32> = None;

        while let Some(msg) = channel.wait().await {
            match msg {
                ChannelMsg::Data { data } => stdout_bytes.extend_from_slice(&data),
                ChannelMsg::ExtendedData { data, ext } if ext == 1 => {
                    stderr_bytes.extend_from_slice(&data);
                }
                ChannelMsg::ExitStatus { exit_status } => {
                    exit_code = Some(exit_status as i32);
                }
                ChannelMsg::ExitSignal { .. } => {
                    if exit_code.is_none() {
                        exit_code = Some(255);
                    }
                }
                ChannelMsg::Close => break,
                _ => {}
            }
        }

        Ok(CommandOutput {
            stdout: String::from_utf8_lossy(&stdout_bytes).into_owned(),
            stderr: String::from_utf8_lossy(&stderr_bytes).into_owned(),
            exit_code: exit_code.unwrap_or(255),
        })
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
