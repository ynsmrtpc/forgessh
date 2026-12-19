use async_trait::async_trait;
use serde::{Deserialize, Serialize};
use thiserror::Error;

use crate::models::ServerType;

#[derive(Debug, Error)]
pub enum SshError {
    #[error("SSH bağlantısı kurulamadı: {0}")]
    ConnectionFailed(String),
    #[error("Kimlik doğrulama başarısız: {0}")]
    AuthFailed(String),
    #[error("Komut yürütme hatası: {0}")]
    CommandFailed(String),
    #[error("Bağlantı zaman aşımına uğradı")]
    Timeout,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CommandOutput {
    pub stdout: String,
    pub stderr: String,
    pub exit_code: i32,
}

#[derive(Debug, Clone)]
pub struct SshConnectionConfig {
    pub host: String,
    pub port: u16,
    pub username: String,
    pub server_type: ServerType,
    pub private_key_path: Option<String>,
    pub password: Option<String>,
    pub expected_host_key_fingerprint: Option<String>,
}

/// Tüm SSH işlemleri (gerçek russh ve izole MockSshTransport) bu trait arkasında çalışır.
#[async_trait]
pub trait SshTransport: Send + Sync {
    async fn connect(&mut self, config: &SshConnectionConfig) -> Result<(), SshError>;
    async fn exec(&self, command: &str) -> Result<CommandOutput, SshError>;
    async fn disconnect(&mut self) -> Result<(), SshError>;
    fn is_connected(&self) -> bool;
    /// Bağlantı sırasında gözlemlenen sunucu SSH anahtarı SHA-256 parmak izi (gerçek SSH için).
    fn observed_host_key_fingerprint(&self) -> Option<String> {
        None
    }
}
