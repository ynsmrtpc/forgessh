use serde::{Deserialize, Serialize};
use std::collections::HashMap;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum SshAuthKind {
    KeyFile,
    Password,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Default)]
#[serde(rename_all = "snake_case")]
pub enum ServerType {
    #[default]
    Auto,
    Linux,
    Termux,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ServerProfile {
    pub id: String,
    pub name: String,
    pub host: String,
    pub port: u16,
    pub username: String,
    pub auth_kind: SshAuthKind,
    #[serde(default)]
    pub server_type: ServerType,
    #[serde(default)]
    pub is_termux: bool,
    pub os_label: String,
    pub arch: String,
    pub ram_total_mb: u64,
    pub swap_total_mb: u64,
    pub connected: bool,
    #[serde(default)]
    pub ssh_host_key_fingerprint: Option<String>,
    #[serde(default)]
    pub aapanel_port: Option<u16>,
    #[serde(default)]
    pub aapanel_use_tls: Option<bool>,
    #[serde(default)]
    pub aapanel_api_configured: bool,
    #[serde(default)]
    pub sudo_password_configured: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VaultServerInput {
    pub id: Option<String>,
    pub name: String,
    pub host: String,
    pub port: u16,
    pub username: String,
    pub auth_kind: SshAuthKind,
    #[serde(default)]
    pub server_type: ServerType,
    pub private_key_path: Option<String>,
    pub password: Option<String>,
    /// `None`: mevcut değer korunur; boş metin: kayıtlı sudo parolası silinir.
    #[serde(default)]
    pub sudo_password: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ListeningPort {
    pub port: u16,
    pub protocol: String,
    pub process: String,
    pub bind_address: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct InstalledSoftware {
    pub recipe_id: String,
    pub name: String,
    pub version: String,
    pub protected: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ServerInventory {
    pub server_id: String,
    pub os_pretty_name: String,
    pub kernel: String,
    pub arch: String,
    pub cpu_cores: u32,
    /// Okunamadıysa `None` (ör. /proc/stat erişimi kapalı Android cihazlar).
    pub cpu_usage_pct: Option<f32>,
    pub ram_used_mb: u64,
    pub ram_total_mb: u64,
    pub swap_used_mb: u64,
    pub swap_total_mb: u64,
    pub disk_used_gb: f32,
    pub disk_total_gb: f32,
    pub listening_ports: Vec<ListeningPort>,
    pub installed_software: Vec<InstalledSoftware>,
    pub scanned_at_iso: String,
    #[serde(default)]
    pub is_termux: bool,
    #[serde(default)]
    pub home_dir: Option<String>,
    #[serde(default)]
    pub prefix_dir: Option<String>,
    #[serde(default)]
    pub ports_unavailable: bool,
    #[serde(default)]
    pub android_version: Option<String>,
    #[serde(default)]
    pub device_model: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpgradablePackage {
    pub name: String,
    pub current_version: Option<String>,
    pub new_version: String,
    pub security: bool,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateStatus {
    pub supported: bool,
    pub packages: Vec<UpgradablePackage>,
    /// Paket listesinin son yenilenme zamanı (Unix saniyesi).
    pub lists_refreshed_at: Option<i64>,
    pub automatic_updates: bool,
    pub reboot_required: bool,
    pub reboot_packages: Vec<String>,
    pub upgrade_commands: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VaultStatus {
    /// Anahtar işletim sistemi anahtarlığında mı, yoksa kasa klasöründeki dosyada mı?
    pub key_in_keychain: bool,
    /// Kasa açılamadıysa nedeni; bu durumda kayıtlar gösterilemez ve değişiklikler kaydedilmez.
    pub load_error: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RecipeSpec {
    pub id: String,
    pub name: String,
    pub category: String,
    pub description: String,
    pub supported_os: Vec<String>,
    pub min_ram_mb: u64,
    pub ports: Vec<u16>,
    pub detect_cmd: String,
    pub install_steps: Vec<String>,
    pub verify_cmd: String,
    pub rollback_cmd: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct QueuePlanItem {
    pub id: String,
    pub recipe_id: String,
    pub name: String,
    pub ports: Vec<u16>,
    pub port_overrides: HashMap<u16, u16>,
    pub custom_steps: Option<Vec<String>>,
    pub injected_by_system: bool,
    pub reason: Option<String>,
    /// Öğe SSH portunu değiştiriyorsa, giriş doğrulandıktan sonra kasaya yazılacak yeni port.
    #[serde(default)]
    pub ssh_port_after: Option<u16>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PortConflict {
    pub port: u16,
    pub source_a: String,
    pub source_b: String,
    pub severity: String,
    pub suggested_port: u16,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DryRunStep {
    pub item_id: String,
    pub item_name: String,
    pub commands: Vec<String>,
    pub ports: Vec<u16>,
    pub min_ram_mb: u64,
    pub injected_by_system: bool,
    pub verify_cmd: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DryRunPlan {
    pub server_id: String,
    pub steps: Vec<DryRunStep>,
    pub conflicts: Vec<PortConflict>,
    pub total_min_ram_mb: u64,
    pub swap_recommended: bool,
    pub open_ports: Vec<u16>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct InstallLogEvent {
    pub server_id: String,
    pub step_index: usize,
    pub total_steps: usize,
    pub item_name: String,
    pub level: String,
    pub line: String,
    pub timestamp: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HardeningConfig {
    pub copy_ssh_key: bool,
    pub public_key_content: Option<String>,
    pub disable_root_login: bool,
    pub disable_password_auth: bool,
    pub custom_ssh_port: Option<u16>,
    pub enable_ufw: bool,
    pub ufw_allowed_ports: Vec<u16>,
    pub enable_fail2ban: bool,
    pub enable_unattended_upgrades: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AiDoctorRequest {
    pub provider: String,
    pub endpoint: String,
    pub model: String,
    pub api_key: Option<String>,
    pub log_tail: String,
    pub server_os: String,
    /// Yanıtın dili ("tr" veya "en"); belirtilmezse Türkçe.
    #[serde(default)]
    pub language: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AiDoctorDiagnosis {
    pub summary: String,
    pub root_cause: String,
    pub suggested_command: Option<String>,
    pub warning: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DockerContainer {
    pub id: String,
    pub name: String,
    pub image: String,
    pub state: String,
    pub status: String,
    pub ports: String,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DockerImage {
    pub id: String,
    pub repository: String,
    pub tag: String,
    pub size: String,
    pub created_since: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DockerOverview {
    pub server_id: String,
    pub docker_installed: bool,
    pub docker_version: Option<String>,
    pub containers: Vec<DockerContainer>,
    pub images: Vec<DockerImage>,
    pub fetched_at_iso: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DockerRunRequest {
    pub image: String,
    pub name: Option<String>,
    pub ports: Vec<String>,
    pub env_vars: Vec<String>,
    pub volumes: Vec<String>,
    pub restart_policy: String,
    pub extra_args: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CronJob {
    pub id: String,
    pub line_index: usize,
    pub schedule: String,
    pub command: String,
    pub enabled: bool,
    pub source: String,
    pub comment: Option<String>,
    /// İşin hemen üstündeki açıklama satırları; yalnızca gösterim içindir.
    pub heading: Option<String>,
    /// Sistem cron dosyalarındaki çalıştıran kullanıcı sütunu.
    pub run_as: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CronOverview {
    pub server_id: String,
    pub user_jobs: Vec<CronJob>,
    pub system_jobs: Vec<CronJob>,
    pub fetched_at_iso: String,
    /// Sunucu saat diliminin UTC'ye göre farkı (dakika); okunamazsa boş.
    pub utc_offset_minutes: Option<i32>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CronJobInput {
    pub schedule: String,
    pub command: String,
    pub comment: Option<String>,
    pub enabled: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SystemdService {
    pub unit: String,
    pub load_state: String,
    pub active_state: String,
    pub sub_state: String,
    pub description: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SystemdOverview {
    pub server_id: String,
    pub services: Vec<SystemdService>,
    pub fetched_at_iso: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RemoteFileEntry {
    pub name: String,
    pub path: String,
    pub is_dir: bool,
    pub size_bytes: u64,
    pub permissions: String,
    pub modified: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RemoteDirListing {
    pub server_id: String,
    pub path: String,
    pub entries: Vec<RemoteFileEntry>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RemoteFileContent {
    pub path: String,
    pub content: String,
    pub size_bytes: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppUpdateCheck {
    pub current_version: String,
    pub latest_version: String,
    pub update_available: bool,
    pub release_name: String,
    pub release_notes: String,
    pub published_at: Option<String>,
    pub release_url: String,
    pub asset_name: Option<String>,
    pub asset_download_url: Option<String>,
    pub asset_size_bytes: Option<u64>,
    pub platform: String,
    pub can_auto_install: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppUpdateProgressEvent {
    pub stage: String,
    pub downloaded_bytes: u64,
    pub total_bytes: Option<u64>,
    pub percent: Option<u8>,
    pub message: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppUpdateInstallResult {
    pub mode: String,
    pub file_path: String,
    pub message: String,
    pub will_exit: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TermuxBatteryInfo {
    pub percentage: Option<u8>,
    pub status: Option<String>,
    pub plugged: Option<String>,
    pub health: Option<String>,
    pub temperature: Option<f32>,
    pub voltage: Option<i64>,
    pub current: Option<i64>,
    pub age_seconds: Option<u64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TermuxWifiInfo {
    pub ip: Option<String>,
    pub ssid: Option<String>,
    pub rssi: Option<i32>,
    pub link_speed_mbps: Option<i32>,
    pub frequency_mhz: Option<i32>,
    pub age_seconds: Option<u64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TermuxDeviceStatus {
    pub is_termux: bool,
    pub termux_version: Option<String>,
    pub prefix_dir: String,
    pub home_dir: String,
    pub android_version: Option<String>,
    pub device_model: Option<String>,
    pub battery: Option<TermuxBatteryInfo>,
    pub wifi: Option<TermuxWifiInfo>,
    pub termux_api_available: bool,
    pub termux_services_available: bool,
    pub storage_linked: bool,
    pub panel_detected: bool,
    pub wake_lock_likely_active: Option<bool>,
    pub note: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TermuxServiceInfo {
    pub name: String,
    pub state: String,
    pub pid: Option<u32>,
    pub since_seconds: Option<u64>,
    pub autostart: bool,
    pub has_log: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TermuxServicesResponse {
    pub installed: bool,
    pub sv_dir: String,
    pub services: Vec<TermuxServiceInfo>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TermuxActionResult {
    pub ok: bool,
    pub output: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TermuxServiceLogResult {
    pub ok: bool,
    pub text: String,
    pub path: String,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum WebProviderKind {
    Aapanel,
    NativeLinux,
    Termux,
    None,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum WebSiteType {
    Php,
    Static,
    Proxy,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum WebAccessMode {
    SshReadonly,
    AapanelApi,
    SshNative,
}

#[derive(Debug, Clone, Copy, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum DbEngine {
    Mariadb,
    Mysql,
    Postgresql,
    #[default]
    Unknown,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AaPanelInfo {
    pub detected: bool,
    pub port: Option<u16>,
    pub use_tls: bool,
    pub version: Option<String>,
    pub has_entrance_path: bool,
    pub api_enabled: bool,
    pub api_key_configured: bool,
    pub panel_status: Option<String>,
    pub tunnel_ready: bool,
    pub warning: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WebSiteItem {
    pub id: String,
    pub name: String,
    pub domain: Option<String>,
    pub port: Option<u16>,
    pub site_type: WebSiteType,
    pub root_path: Option<String>,
    pub proxy_target: Option<String>,
    pub enabled: bool,
    pub php_version: Option<String>,
    pub ssl_enabled: bool,
    pub ssl_days_left: Option<i64>,
    pub source: WebProviderKind,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WebDatabaseItem {
    pub name: String,
    pub engine: DbEngine,
    pub username: Option<String>,
    pub host: Option<String>,
    pub size_bytes: Option<u64>,
    pub table_count: Option<u64>,
    pub source: WebProviderKind,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WebSslCertItem {
    pub domain: String,
    pub issuer: Option<String>,
    pub expires_at: Option<String>,
    pub days_left: Option<i64>,
    pub cert_path: String,
    pub source: WebProviderKind,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WebFtpItem {
    pub name: String,
    pub path: Option<String>,
    pub status: String,
    pub source: WebProviderKind,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Pm2AppItem {
    pub name: String,
    pub pm_id: u32,
    pub status: String,
    pub pid: Option<u32>,
    pub memory_bytes: Option<u64>,
    pub cpu_percent: Option<f32>,
    pub uptime_seconds: Option<u64>,
    pub restarts: Option<u32>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct WebCapabilities {
    pub can_create_site: bool,
    pub can_toggle_site: bool,
    pub can_delete_site: bool,
    pub can_read_site_config: bool,
    pub can_create_db: bool,
    pub can_delete_db: bool,
    pub can_backup_db: bool,
    pub can_renew_ssl: bool,
    pub can_manage_ftp: bool,
    pub can_manage_pm2: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WebStackOverview {
    pub provider: WebProviderKind,
    pub access_mode: WebAccessMode,
    pub provider_label: String,
    pub aapanel: Option<AaPanelInfo>,
    pub web_server: Option<String>,
    pub db_engine: DbEngine,
    pub pm2_installed: bool,
    pub sites: Vec<WebSiteItem>,
    pub databases: Vec<WebDatabaseItem>,
    pub ssl_certs: Vec<WebSslCertItem>,
    pub ftp_accounts: Vec<WebFtpItem>,
    pub pm2_apps: Vec<Pm2AppItem>,
    pub capabilities: WebCapabilities,
    pub notes: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AaPanelCredentialsInput {
    pub server_id: String,
    pub api_key: String,
    pub port: Option<u16>,
    pub use_tls: Option<bool>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WebSiteCreateInput {
    pub server_id: String,
    pub name: String,
    pub domain: Option<String>,
    pub port: Option<u16>,
    pub site_type: WebSiteType,
    pub root_path: Option<String>,
    pub proxy_target: Option<String>,
    pub php_version: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WebDbCreateInput {
    pub server_id: String,
    pub name: String,
    pub username: Option<String>,
    pub password: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WebActionResult {
    pub ok: bool,
    pub message: String,
    pub output: Option<String>,
    pub backup_path: Option<String>,
    pub generated_password: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WebSiteConfigResult {
    pub ok: bool,
    pub path: String,
    pub content: String,
}
