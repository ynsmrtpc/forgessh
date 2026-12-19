use std::path::PathBuf;
use std::sync::Arc;
use std::time::Duration;

use async_trait::async_trait;
use russh::client::{self, Handle, Handler};
use russh::keys::key::PrivateKeyWithHashAlg;
use russh::keys::{load_secret_key, HashAlg, PrivateKey, PublicKey};
use russh::{ChannelMsg, Disconnect};

use super::transport::{CommandOutput, SshConnectionConfig, SshError, SshTransport};

/// İç SSH istemci olay işleyicisi.
struct ClientHandler;

#[async_trait]
impl Handler for ClientHandler {
    type Error = russh::Error;

    async fn check_server_key(
        &mut self,
        _server_public_key: &PublicKey,
    ) -> Result<bool, Self::Error> {
        Ok(true)
    }
}

/// Gerçek `russh` 0.49 tabanlı SSH aktarım katmanı.
pub struct RusshTransport {
    session: Option<Handle<ClientHandler>>,
}

impl Default for RusshTransport {
    fn default() -> Self {
        Self::new()
    }
}

impl RusshTransport {
    pub fn new() -> Self {
        Self { session: None }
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
    session: &mut Handle<ClientHandler>,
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

#[async_trait]
impl SshTransport for RusshTransport {
    async fn connect(&mut self, config: &SshConnectionConfig) -> Result<(), SshError> {
        if let Some(old_session) = self.session.take() {
            let _ = old_session
                .disconnect(Disconnect::ByApplication, "", "tr")
                .await;
        }

        let client_config = Arc::new(client::Config {
            keepalive_interval: Some(Duration::from_secs(30)),
            ..Default::default()
        });

        let mut session = tokio::time::timeout(
            Duration::from_secs(15),
            client::connect(
                client_config,
                (config.host.as_str(), config.port),
                ClientHandler,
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
                let private_key = load_secret_key(&resolved_path, config.password.as_deref())
                    .map_err(|e| {
                        SshError::AuthFailed(format!("Özel anahtar yüklenemedi: {e}"))
                    })?;
                authenticate_with_key(&mut session, &config.username, Arc::new(private_key))
                    .await?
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
}
