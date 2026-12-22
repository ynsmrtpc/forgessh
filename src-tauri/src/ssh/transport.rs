use async_trait::async_trait;
use serde::{Deserialize, Serialize};
use thiserror::Error;
use tokio::sync::watch;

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
    #[error("Kurulum durduruldu")]
    Cancelled,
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
    /// `sudo` parola istiyorsa kullanılacak parola.
    pub sudo_password: Option<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum OutputStream {
    Stdout,
    Stderr,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
pub enum CancelLevel {
    None,
    /// Çalışan komut bitince dur.
    AfterCommand,
    /// Çalışan komutu sonlandır.
    Now,
}

/// Çalışan kurulum kuyruğunu durdurma isteğini taşır.
#[derive(Debug, Clone)]
pub struct CancelToken(watch::Sender<CancelLevel>);

impl Default for CancelToken {
    fn default() -> Self {
        Self(watch::Sender::new(CancelLevel::None))
    }
}

impl CancelToken {
    pub fn reset(&self) {
        self.0.send_replace(CancelLevel::None);
    }

    /// İstek yalnızca yükseltilebilir.
    pub fn request(&self, level: CancelLevel) {
        self.0.send_modify(|current| *current = level.max(*current));
    }

    pub fn is_requested(&self) -> bool {
        *self.0.borrow() != CancelLevel::None
    }

    pub fn is_now(&self) -> bool {
        *self.0.borrow() == CancelLevel::Now
    }

    pub async fn wait_for_now(&self) {
        let mut receiver = self.0.subscribe();
        // Gönderici self içinde yaşadığı için kanal kapanamaz.
        let _ = receiver.wait_for(|level| *level == CancelLevel::Now).await;
    }
}

pub type LineSink<'a> = dyn FnMut(OutputStream, &str) + Send + 'a;

/// Tüm SSH işlemleri (gerçek russh ve izole MockSshTransport) bu trait arkasında çalışır.
#[async_trait]
pub trait SshTransport: Send + Sync {
    async fn connect(&mut self, config: &SshConnectionConfig) -> Result<(), SshError>;
    async fn exec(&self, command: &str) -> Result<CommandOutput, SshError>;
    /// Komutu çalıştırır, çıktıyı satır satır geldikçe iletir ve çıkış kodunu döner.
    async fn exec_streaming(
        &self,
        command: &str,
        on_line: &mut LineSink<'_>,
        _cancel: &CancelToken,
    ) -> Result<i32, SshError> {
        let output = self.exec(command).await?;
        for line in output.stdout.lines() {
            on_line(OutputStream::Stdout, line);
        }
        for line in output.stderr.lines() {
            on_line(OutputStream::Stderr, line);
        }
        Ok(output.exit_code)
    }
    async fn disconnect(&mut self) -> Result<(), SshError>;
    fn is_connected(&self) -> bool;
    /// Bağlantı sırasında gözlemlenen sunucu SSH anahtarı SHA-256 parmak izi (gerçek SSH için).
    fn observed_host_key_fingerprint(&self) -> Option<String> {
        None
    }
}
