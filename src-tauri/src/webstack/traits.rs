use async_trait::async_trait;

use crate::models::{
    Pm2AppItem, WebActionResult, WebCapabilities, WebDatabaseItem, WebDbCreateInput, WebFtpItem,
    WebProviderKind, WebSiteConfigResult, WebSiteCreateInput, WebSiteItem, WebSslCertItem,
    WebStackOverview,
};
use crate::ssh::transport::SshTransport;

/// Web sitesi yönetimi soyutlaması (Nginx, aaPanel, Termux vb.).
#[async_trait]
pub trait WebSiteManager: Send + Sync {
    async fn list_sites(&self, transport: &dyn SshTransport) -> Result<Vec<WebSiteItem>, String>;
    async fn create_site(
        &self,
        transport: &dyn SshTransport,
        input: &WebSiteCreateInput,
    ) -> Result<WebActionResult, String>;
    async fn toggle_site(
        &self,
        transport: &dyn SshTransport,
        id: &str,
        enabled: bool,
    ) -> Result<WebActionResult, String>;
    async fn delete_site(
        &self,
        transport: &dyn SshTransport,
        id: &str,
        delete_files: bool,
    ) -> Result<WebActionResult, String>;
    async fn get_site_config(
        &self,
        transport: &dyn SshTransport,
        id: &str,
    ) -> Result<WebSiteConfigResult, String>;
}

/// Veritabanı yönetimi soyutlaması (MariaDB / MySQL / PostgreSQL / aaPanel).
#[async_trait]
pub trait WebDatabaseManager: Send + Sync {
    async fn list_databases(
        &self,
        transport: &dyn SshTransport,
    ) -> Result<Vec<WebDatabaseItem>, String>;
    async fn create_database(
        &self,
        transport: &dyn SshTransport,
        input: &WebDbCreateInput,
    ) -> Result<WebActionResult, String>;
    async fn delete_database(
        &self,
        transport: &dyn SshTransport,
        name: &str,
        username: Option<&str>,
    ) -> Result<WebActionResult, String>;
    async fn backup_database(
        &self,
        transport: &dyn SshTransport,
        name: &str,
    ) -> Result<WebActionResult, String>;
}

/// SSL sertifikası keşfi ve yenileme soyutlaması.
#[async_trait]
pub trait WebSslManager: Send + Sync {
    async fn list_certs(&self, transport: &dyn SshTransport) -> Result<Vec<WebSslCertItem>, String>;
    async fn renew_cert(
        &self,
        transport: &dyn SshTransport,
        domain: &str,
    ) -> Result<WebActionResult, String>;
}

/// FTP hesap yönetimi soyutlaması.
#[async_trait]
pub trait WebFtpManager: Send + Sync {
    async fn list_ftp_accounts(
        &self,
        transport: &dyn SshTransport,
    ) -> Result<Vec<WebFtpItem>, String>;
    async fn create_ftp_account(
        &self,
        transport: &dyn SshTransport,
        username: &str,
        password: Option<&str>,
        path: Option<&str>,
    ) -> Result<WebActionResult, String>;
    async fn delete_ftp_account(
        &self,
        transport: &dyn SshTransport,
        name: &str,
    ) -> Result<WebActionResult, String>;
}

/// PM2 süreç yönetimi soyutlaması.
#[async_trait]
pub trait WebPm2Manager: Send + Sync {
    async fn list_pm2_apps(&self, transport: &dyn SshTransport) -> Result<Vec<Pm2AppItem>, String>;
    async fn pm2_action(
        &self,
        transport: &dyn SshTransport,
        name: &str,
        action: &str,
    ) -> Result<WebActionResult, String>;
    async fn pm2_logs(
        &self,
        transport: &dyn SshTransport,
        name: &str,
        lines: Option<u32>,
    ) -> Result<WebSiteConfigResult, String>;
}

/// Sağlayıcıdan bağımsız birleşik web yığını sözleşmesi.
#[async_trait]
pub trait WebStackProvider:
    WebSiteManager + WebDatabaseManager + WebSslManager + WebFtpManager + WebPm2Manager + Send + Sync
{
    fn provider_kind(&self) -> WebProviderKind;
    fn provider_label(&self) -> &'static str;
    fn capabilities(&self) -> WebCapabilities;
    async fn inspect_overview(
        &self,
        transport: &dyn SshTransport,
    ) -> Result<WebStackOverview, String>;
}
