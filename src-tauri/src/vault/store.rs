use std::fs;
use std::path::{Path, PathBuf};

use aes_gcm::{
    aead::{Aead, KeyInit, Payload},
    Aes256Gcm, Nonce,
};
use base64::{engine::general_purpose::STANDARD as BASE64, Engine as _};
use rand::{rngs::OsRng, RngCore};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use uuid::Uuid;

use super::key_store::{KeyStore, NoKeychain, OsKeychain};
use crate::models::{ServerProfile, ServerType, SshAuthKind, VaultServerInput, VaultStatus};
use crate::ssh::transport::SshConnectionConfig;

const VAULT_FILE_NAME: &str = "vault.enc";
const KEY_FILE_NAME: &str = ".vault.key";
const VAULT_AAD: &[u8] = b"forgessh-local-vault-v1";
const KEY_LEN: usize = 32;
const NONCE_LEN: usize = 12;

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct VaultSecretRecord {
    #[serde(default)]
    aapanel_api_key: Option<String>,
    #[serde(default)]
    sudo_password: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct VaultEntry {
    profile: ServerProfile,
    private_key_path: Option<String>,
    password: Option<String>,
    #[serde(default)]
    secrets: VaultSecretRecord,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct VaultPlaintext {
    version: u8,
    entries: Vec<VaultEntry>,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct EncryptedVaultEnvelope {
    version: u8,
    key_fingerprint: String,
    nonce_b64: String,
    ciphertext_b64: String,
}

/// Sıfır bulut ilkesiyle çalışan, yerel AES-256-GCM şifreli sunucu kasası.
#[derive(Debug, Clone)]
pub struct LocalVault {
    vault_dir: PathBuf,
    key: [u8; KEY_LEN],
    entries: Vec<VaultEntry>,
    key_in_keychain: bool,
    /// Doluysa kasa açılamamıştır ve diske yazılmaz.
    load_error: Option<String>,
}

impl LocalVault {
    /// Varsayılan yerel veri dizininde (`forgessh/`) kasayı yükler veya başlatır.
    pub fn load_or_init() -> Self {
        Self::load_or_init_with_dir(None)
    }

    /// Tercih edilen veri dizininde kasayı yükler; gerekiyorsa eski `forgessh/` dizininden tek seferlik taşır.
    pub fn load_or_init_with_dir(preferred_dir: Option<PathBuf>) -> Self {
        let legacy_dir = default_vault_dir();
        let vault_dir = preferred_dir.unwrap_or_else(|| legacy_dir.clone());

        migrate_legacy_vault_if_needed(&legacy_dir, &vault_dir);

        match Self::load_or_init_with_store(vault_dir.clone(), &OsKeychain) {
            Ok(vault) => {
                vault.remove_migrated_legacy_key(&legacy_dir);
                vault
            }
            Err(err) => {
                if vault_dir != legacy_dir {
                    eprintln!(
                        "[ForgeSSH Vault] Tercih edilen kasa dizini yüklenemedi ({err}), eski dizin deneniyor."
                    );
                    if let Ok(legacy_vault) = Self::load_existing(&legacy_dir, &OsKeychain) {
                        return legacy_vault;
                    }
                }
                eprintln!("[ForgeSSH Vault] Kasa yüklenemedi ({err}), salt-okunur bellek içi yedek başlatılıyor.");
                let mut key = [0u8; KEY_LEN];
                OsRng.fill_bytes(&mut key);
                Self {
                    vault_dir,
                    key,
                    entries: Vec::new(),
                    key_in_keychain: false,
                    load_error: Some(err),
                }
            }
        }
    }

    /// Belirtilen dizinde, anahtarı dosyada tutarak kasayı yükler veya boş olarak başlatır.
    pub fn load_or_init_at(vault_dir: PathBuf) -> Result<Self, String> {
        Self::load_or_init_with_store(vault_dir, &NoKeychain)
    }

    fn load_or_init_with_store(vault_dir: PathBuf, store: &dyn KeyStore) -> Result<Self, String> {
        fs::create_dir_all(&vault_dir)
            .map_err(|e| format!("Kasa dizini oluşturulamadı: {e}"))?;

        if vault_dir.join(VAULT_FILE_NAME).exists() {
            return Self::load_existing(&vault_dir, store);
        }

        let key_path = vault_dir.join(KEY_FILE_NAME);
        let key = load_or_create_key(&key_path)?;
        let mut vault = Self {
            vault_dir,
            key,
            entries: Vec::new(),
            key_in_keychain: false,
            load_error: None,
        };
        vault.persist()?;
        vault.key_in_keychain = move_key_to_store(&key_path, &key, store);
        Ok(vault)
    }

    /// Var olan kasayı açar; anahtar dosyadaysa ve anahtarlık kullanılabiliyorsa oraya taşır.
    fn load_existing(vault_dir: &Path, store: &dyn KeyStore) -> Result<Self, String> {
        let vault_path = vault_dir.join(VAULT_FILE_NAME);
        let key_path = vault_dir.join(KEY_FILE_NAME);
        let fingerprint = read_envelope(&vault_path)?.key_fingerprint;

        let file_key = match key_path.exists() {
            true => Some(load_or_create_key(&key_path)?),
            false => None,
        };
        let (key, key_in_keychain) = match file_key.filter(|k| key_fingerprint(k) == fingerprint) {
            Some(key) => {
                let entries = read_and_decrypt_entries(&vault_path, &key)?;
                let moved = move_key_to_store(&key_path, &key, store);
                return Ok(Self {
                    vault_dir: vault_dir.to_path_buf(),
                    key,
                    entries,
                    key_in_keychain: moved,
                    load_error: None,
                });
            }
            None => match store.get(&fingerprint) {
                Ok(Some(raw)) => {
                    let key: [u8; KEY_LEN] = raw
                        .try_into()
                        .map_err(|_| "Anahtarlıktaki kasa anahtarı bozuk.".to_string())?;
                    (key, true)
                }
                Ok(None) => {
                    return Err(
                        "Kasa anahtarı bu cihazda bulunamadı. Kasa başka bir bilgisayardan kopyalanmış olabilir."
                            .to_string(),
                    )
                }
                Err(err) => {
                    return Err(format!(
                        "Kasa anahtarı işletim sistemi anahtarlığından okunamadı: {err}"
                    ))
                }
            },
        };

        Ok(Self {
            vault_dir: vault_dir.to_path_buf(),
            key,
            entries: read_and_decrypt_entries(&vault_path, &key)?,
            key_in_keychain,
            load_error: None,
        })
    }

    /// Eski sürümden taşınan kasanın ilk dizininde kalan anahtar kopyasını, aynı anahtar artık
    /// anahtarlıkta güvendeyse siler.
    fn remove_migrated_legacy_key(&self, legacy_dir: &Path) {
        let legacy_key = legacy_dir.join(KEY_FILE_NAME);
        if self.key_in_keychain
            && legacy_dir != self.vault_dir
            && fs::read(&legacy_key).is_ok_and(|raw| raw == self.key)
        {
            let _ = fs::remove_file(&legacy_key);
        }
    }

    pub fn status(&self) -> VaultStatus {
        VaultStatus {
            key_in_keychain: self.key_in_keychain,
            load_error: self.load_error.clone(),
        }
    }

    /// Kasadaki tüm sunucu profillerini (gizli kimlik bilgileri hariç) döner.
    pub fn list_profiles(&self) -> Vec<ServerProfile> {
        self.entries.iter().map(|e| e.profile.clone()).collect()
    }

    /// Yeni sunucu ekler veya mevcut sunucuyu günceller, ardından şifreleyip diske yazar.
    pub fn save_server(&mut self, input: VaultServerInput) -> Result<ServerProfile, String> {
        let name = input.name.trim().to_string();
        let host = input.host.trim().to_string();
        let username = input.username.trim().to_string();

        if name.is_empty() {
            return Err("Sunucu adı boş olamaz.".to_string());
        }
        if host.is_empty() {
            return Err("Sunucu adresi (host) boş olamaz.".to_string());
        }
        if username.is_empty() {
            return Err("SSH kullanıcı adı boş olamaz.".to_string());
        }
        if input.port == 0 {
            return Err("Geçersiz SSH port numarası (0).".to_string());
        }

        let provided_key_path = input
            .private_key_path
            .map(|p| p.trim().to_string())
            .filter(|p| !p.is_empty());
        let provided_password = input.password.filter(|p| !p.is_empty());
        let provided_sudo = input.sudo_password;

        let existing_id = input
            .id
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(str::to_string);

        let saved_profile = if let Some(target_id) = existing_id {
            let entry = self
                .entries
                .iter_mut()
                .find(|e| e.profile.id == target_id)
                .ok_or_else(|| format!("Güncellenecek sunucu bulunamadı: {target_id}"))?;

            let same_auth_kind = entry.profile.auth_kind == input.auth_kind;
            let prev_server_type = entry.profile.server_type;
            let host_changed = entry.profile.host != host;
            entry.profile.name = name;
            entry.profile.host = host;
            entry.profile.port = input.port;
            entry.profile.username = username;
            entry.profile.auth_kind = input.auth_kind.clone();
            entry.profile.server_type = input.server_type;
            // Farklı bir sunucu adresine yönlendirilirse eski TOFU anahtarını sıfırla; aynı hostta port/etiket değişiminde koru.
            if host_changed {
                entry.profile.ssh_host_key_fingerprint = None;
            }
            entry.profile.is_termux = match input.server_type {
                ServerType::Termux => true,
                ServerType::Linux => false,
                ServerType::Auto => {
                    if prev_server_type == ServerType::Auto {
                        entry.profile.is_termux
                    } else {
                        false
                    }
                }
            };

            match input.auth_kind {
                SshAuthKind::KeyFile => {
                    entry.private_key_path = provided_key_path.or_else(|| {
                        if same_auth_kind {
                            entry.private_key_path.clone()
                        } else {
                            None
                        }
                    });
                    entry.password = provided_password.or_else(|| {
                        if same_auth_kind {
                            entry.password.clone()
                        } else {
                            None
                        }
                    });
                }
                SshAuthKind::Password => {
                    entry.private_key_path = None;
                    entry.password = provided_password.or_else(|| {
                        if same_auth_kind {
                            entry.password.clone()
                        } else {
                            None
                        }
                    });
                }
            }

            if let Some(sudo) = provided_sudo {
                entry.secrets.sudo_password = Some(sudo).filter(|p| !p.is_empty());
            } else if host_changed {
                // Kayıtlı sudo parolası başka bir sunucuya gönderilmesin.
                entry.secrets.sudo_password = None;
            }
            entry.profile.sudo_password_configured = entry.secrets.sudo_password.is_some();

            entry.profile.clone()
        } else {
            let sudo_password = provided_sudo.filter(|p| !p.is_empty());
            let new_id = Uuid::new_v4().to_string();
            let profile = ServerProfile {
                id: new_id,
                name,
                host,
                port: input.port,
                username,
                auth_kind: input.auth_kind.clone(),
                server_type: input.server_type,
                is_termux: input.server_type == ServerType::Termux,
                os_label: "Keşif bekleniyor".to_string(),
                arch: "--".to_string(),
                ram_total_mb: 0,
                swap_total_mb: 0,
                connected: false,
                ssh_host_key_fingerprint: None,
                aapanel_port: None,
                aapanel_use_tls: None,
                aapanel_api_configured: false,
                sudo_password_configured: sudo_password.is_some(),
            };

            let (private_key_path, password) = match input.auth_kind {
                SshAuthKind::KeyFile => (provided_key_path, provided_password),
                SshAuthKind::Password => (None, provided_password),
            };

            self.entries.push(VaultEntry {
                profile: profile.clone(),
                private_key_path,
                password,
                secrets: VaultSecretRecord {
                    sudo_password,
                    ..VaultSecretRecord::default()
                },
            });
            profile
        };

        self.persist()?;
        Ok(saved_profile)
    }

    /// Belirtilen sunucuyu kasadan siler ve güncel kasayı diske yazar.
    pub fn delete_server(&mut self, server_id: &str) -> Result<(), String> {
        let before = self.entries.len();
        self.entries.retain(|e| e.profile.id != server_id);
        if self.entries.len() == before {
            return Err(format!("Silinecek sunucu bulunamadı: {server_id}"));
        }
        self.persist()
    }

    /// SSH taşıyıcı katmanı için kimlik bilgilerini içeren bağlantı yapılandırmasını döner.
    pub fn get_connection_config(&self, server_id: &str) -> Result<SshConnectionConfig, String> {
        let entry = self
            .entries
            .iter()
            .find(|e| e.profile.id == server_id)
            .ok_or_else(|| format!("Sunucu bulunamadı: {server_id}"))?;

        Ok(SshConnectionConfig {
            host: entry.profile.host.clone(),
            port: entry.profile.port,
            username: entry.profile.username.clone(),
            server_type: entry.profile.server_type,
            private_key_path: entry.private_key_path.clone(),
            password: entry.password.clone(),
            expected_host_key_fingerprint: entry.profile.ssh_host_key_fingerprint.clone(),
            // Parolayla girişte sudo çoğunlukla aynı parolayı ister; ayrıca girilmişse o kullanılır.
            sudo_password: entry
                .secrets
                .sudo_password
                .clone()
                .or_else(|| match entry.profile.auth_kind {
                    SshAuthKind::Password => entry.password.clone(),
                    SshAuthKind::KeyFile => None,
                })
                .filter(|_| entry.profile.username != "root"),
        })
    }

    /// Sunucunun SSH portunu günceller (yeni portla giriş doğrulandıktan sonra çağrılır).
    pub fn set_server_port(&mut self, server_id: &str, port: u16) -> Result<(), String> {
        let entry = self
            .entries
            .iter_mut()
            .find(|e| e.profile.id == server_id)
            .ok_or_else(|| format!("Sunucu bulunamadı: {server_id}"))?;
        entry.profile.port = port;
        self.persist()
    }

    /// İlk başarılı bağlantıda SSH sunucu anahtar parmak izini sabitler; mevcut değer farklıysa reddeder.
    pub fn set_host_key_fingerprint(
        &mut self,
        server_id: &str,
        fingerprint: &str,
    ) -> Result<(), String> {
        let fp = fingerprint.trim();
        if fp.is_empty() {
            return Ok(());
        }
        let changed = {
            let entry = self
                .entries
                .iter_mut()
                .find(|e| e.profile.id == server_id)
                .ok_or_else(|| format!("Sunucu bulunamadı: {server_id}"))?;
            match entry.profile.ssh_host_key_fingerprint.as_deref() {
                Some(existing) if existing == fp => false,
                Some(existing) => {
                    return Err(format!(
                        "Kayıtlı SSH parmak izi farklı olduğu için üzerine yazılamadı. Beklenen: {existing}, Gözlenen: {fp}."
                    ));
                }
                None => {
                    entry.profile.ssh_host_key_fingerprint = Some(fp.to_string());
                    true
                }
            }
        };
        if changed {
            self.persist()?;
        }
        Ok(())
    }

    /// Kullanıcının açıkça onayladığı yeni sunucu anahtarını eskisinin yerine sabitler.
    pub fn replace_host_key_fingerprint(
        &mut self,
        server_id: &str,
        fingerprint: &str,
    ) -> Result<(), String> {
        let fp = fingerprint.trim();
        if !fp.strip_prefix("SHA256:").is_some_and(|hash| !hash.is_empty()) {
            return Err("Geçersiz SSH parmak izi (SHA256:... bekleniyor).".to_string());
        }
        let entry = self
            .entries
            .iter_mut()
            .find(|e| e.profile.id == server_id)
            .ok_or_else(|| format!("Sunucu bulunamadı: {server_id}"))?;
        entry.profile.ssh_host_key_fingerprint = Some(fp.to_string());
        self.persist()
    }

    /// Şifreli kasadan aaPanel API anahtarı ile bağlantı tercihlerini döner (API anahtarı profile sızdırılmaz).
    pub fn get_aapanel_credentials(
        &self,
        server_id: &str,
    ) -> Result<(Option<String>, Option<u16>, Option<bool>), String> {
        let entry = self
            .entries
            .iter()
            .find(|e| e.profile.id == server_id)
            .ok_or_else(|| format!("Sunucu bulunamadı: {server_id}"))?;
        Ok((
            entry.secrets.aapanel_api_key.clone(),
            entry.profile.aapanel_port,
            entry.profile.aapanel_use_tls,
        ))
    }

    /// aaPanel API anahtarını yalnızca şifreli kasa sır alanında saklar ve güvenli meta veriyi günceller.
    pub fn save_aapanel_credentials(
        &mut self,
        server_id: &str,
        api_key: Option<String>,
        port: Option<u16>,
        use_tls: Option<bool>,
    ) -> Result<(), String> {
        if port == Some(0) {
            return Err("Geçersiz aaPanel port numarası (0).".to_string());
        }
        let cleaned_key = api_key
            .map(|k| k.trim().to_string())
            .filter(|k| !k.is_empty());
        {
            let entry = self
                .entries
                .iter_mut()
                .find(|e| e.profile.id == server_id)
                .ok_or_else(|| format!("Sunucu bulunamadı: {server_id}"))?;
            if let Some(key) = cleaned_key {
                entry.secrets.aapanel_api_key = Some(key);
            }
            if port.is_some() {
                entry.profile.aapanel_port = port;
            }
            if use_tls.is_some() {
                entry.profile.aapanel_use_tls = use_tls;
            }
            entry.profile.aapanel_api_configured = entry.secrets.aapanel_api_key.is_some();
        }
        self.persist()
    }

    /// Kayıtlı aaPanel API anahtarını ve bağlantı geçersiz kılmalarını kasadan temizler.
    pub fn clear_aapanel_credentials(&mut self, server_id: &str) -> Result<(), String> {
        {
            let entry = self
                .entries
                .iter_mut()
                .find(|e| e.profile.id == server_id)
                .ok_or_else(|| format!("Sunucu bulunamadı: {server_id}"))?;
            entry.secrets.aapanel_api_key = None;
            entry.profile.aapanel_api_configured = false;
            entry.profile.aapanel_port = None;
            entry.profile.aapanel_use_tls = None;
        }
        self.persist()
    }

    /// aaPanel keşfinden gelen port ve TLS meta bilgisini yalnızca değiştiyse günceller.
    pub fn update_aapanel_metadata(
        &mut self,
        server_id: &str,
        port: Option<u16>,
        use_tls: Option<bool>,
    ) {
        if let Some(entry) = self.entries.iter_mut().find(|e| e.profile.id == server_id) {
            let mut changed = false;
            if let Some(p) = port {
                if p > 0 && entry.profile.aapanel_port != Some(p) {
                    entry.profile.aapanel_port = Some(p);
                    changed = true;
                }
            }
            if let Some(tls) = use_tls {
                if entry.profile.aapanel_use_tls != Some(tls) {
                    entry.profile.aapanel_use_tls = Some(tls);
                    changed = true;
                }
            }
            if changed {
                if let Err(err) = self.persist() {
                    eprintln!("[ForgeSSH Vault] aaPanel meta verisi diske yazılamadı: {err}");
                }
            }
        }
    }

    /// Sunucunun kayıtlı tip ayarına ve son keşfine göre Termux olup olmadığını döner.
    pub fn is_server_termux(&self, server_id: &str) -> Result<bool, String> {
        let entry = self
            .entries
            .iter()
            .find(|e| e.profile.id == server_id)
            .ok_or_else(|| format!("Sunucu bulunamadı: {server_id}"))?;

        Ok(match entry.profile.server_type {
            ServerType::Termux => true,
            ServerType::Linux => false,
            ServerType::Auto => entry.profile.is_termux,
        })
    }

    /// Keşif veya bağlantı sonrasında sunucu donanım/durum meta verilerini günceller.
    #[allow(clippy::too_many_arguments)]
    pub fn update_server_metadata(
        &mut self,
        server_id: &str,
        os_label: String,
        arch: String,
        ram_total_mb: u64,
        swap_total_mb: u64,
        connected: bool,
        is_termux: bool,
    ) {
        if let Some(entry) = self.entries.iter_mut().find(|e| e.profile.id == server_id) {
            entry.profile.os_label = os_label;
            entry.profile.arch = arch;
            entry.profile.ram_total_mb = ram_total_mb;
            entry.profile.swap_total_mb = swap_total_mb;
            entry.profile.connected = connected;
            entry.profile.is_termux = match entry.profile.server_type {
                ServerType::Termux => true,
                ServerType::Linux => false,
                ServerType::Auto => is_termux,
            };
            if let Err(err) = self.persist() {
                eprintln!("[ForgeSSH Vault] Meta veri diske yazılamadı: {err}");
            }
        }
    }

    fn persist(&self) -> Result<(), String> {
        if self.load_error.is_some() {
            return Err(
                "Yerel kasa disk üzerinden yüklenemediği için kalıcı yazma devre dışı."
                    .to_string(),
            );
        }
        fs::create_dir_all(&self.vault_dir)
            .map_err(|e| format!("Kasa dizini oluşturulamadı: {e}"))?;

        let plaintext = VaultPlaintext {
            version: 1,
            entries: self.entries.clone(),
        };
        let plaintext_bytes = serde_json::to_vec(&plaintext)
            .map_err(|e| format!("Kasa verisi serileştirilemedi: {e}"))?;

        let mut nonce_bytes = [0u8; NONCE_LEN];
        OsRng.fill_bytes(&mut nonce_bytes);

        let cipher = Aes256Gcm::new_from_slice(&self.key)
            .map_err(|e| format!("AES-256-GCM başlatılamadı: {e}"))?;
        let nonce = Nonce::from_slice(&nonce_bytes);

        let ciphertext = cipher
            .encrypt(
                nonce,
                Payload {
                    msg: &plaintext_bytes,
                    aad: VAULT_AAD,
                },
            )
            .map_err(|_| "Kasa şifreleme işlemi başarısız oldu.".to_string())?;

        let envelope = EncryptedVaultEnvelope {
            version: 1,
            key_fingerprint: key_fingerprint(&self.key),
            nonce_b64: BASE64.encode(nonce_bytes),
            ciphertext_b64: BASE64.encode(ciphertext),
        };
        let encoded = serde_json::to_vec_pretty(&envelope)
            .map_err(|e| format!("Şifreli zarf oluşturulamadı: {e}"))?;

        let vault_path = self.vault_dir.join(VAULT_FILE_NAME);
        let tmp_path = self.vault_dir.join("vault.enc.tmp");
        write_restricted_file(&tmp_path, &encoded)?;
        fs::rename(&tmp_path, &vault_path)
            .map_err(|e| format!("Şifreli kasa dosyası güncellenemedi: {e}"))?;

        Ok(())
    }
}

fn default_vault_dir() -> PathBuf {
    dirs::data_local_dir()
        .unwrap_or_else(std::env::temp_dir)
        .join("forgessh")
}

fn migrate_legacy_vault_if_needed(legacy_dir: &Path, target_dir: &Path) {
    if legacy_dir == target_dir {
        return;
    }

    let target_vault = target_dir.join(VAULT_FILE_NAME);
    let target_key = target_dir.join(KEY_FILE_NAME);
    if target_vault.exists() || target_key.exists() {
        return;
    }

    let legacy_vault = legacy_dir.join(VAULT_FILE_NAME);
    let legacy_key = legacy_dir.join(KEY_FILE_NAME);
    if !legacy_vault.exists() || !legacy_key.exists() {
        return;
    }

    if let Err(err) = fs::create_dir_all(target_dir) {
        eprintln!("[ForgeSSH Vault] Hedef kasa dizini oluşturulamadı ({err}).");
        return;
    }

    let Ok(key_bytes) = fs::read(&legacy_key) else {
        eprintln!("[ForgeSSH Vault] Eski kasa anahtarı okunamadı.");
        return;
    };
    let Ok(vault_bytes) = fs::read(&legacy_vault) else {
        eprintln!("[ForgeSSH Vault] Eski kasa dosyası okunamadı.");
        return;
    };

    if let Err(err) = write_restricted_new_file(&target_key, &key_bytes) {
        eprintln!("[ForgeSSH Vault] Taşıma sırasında anahtar yazılamadı ({err}).");
        return;
    }
    if let Err(err) = write_restricted_file(&target_vault, &vault_bytes) {
        eprintln!("[ForgeSSH Vault] Taşıma sırasında kasa yazılamadı ({err}).");
        let _ = fs::remove_file(&target_key);
    }
}

fn load_or_create_key(key_path: &Path) -> Result<[u8; KEY_LEN], String> {
    if key_path.exists() {
        let raw = fs::read(key_path)
            .map_err(|e| format!("Cihaz anahtarı okunamadı: {e}"))?;
        if raw.len() != KEY_LEN {
            return Err(format!(
                "Geçersiz cihaz anahtarı uzunluğu: {} bayt (beklenen {KEY_LEN} bayt)",
                raw.len()
            ));
        }
        ensure_owner_only_permissions(key_path)?;
        let mut key = [0u8; KEY_LEN];
        key.copy_from_slice(&raw);
        return Ok(key);
    }

    let mut key = [0u8; KEY_LEN];
    OsRng.fill_bytes(&mut key);
    write_restricted_new_file(key_path, &key)?;
    Ok(key)
}

/// Anahtarı anahtarlığa yazar ve dosyayı yalnızca geri okunan değer birebir aynıysa siler.
/// Anahtarlık kullanılamıyorsa anahtar dosyada kalır.
fn move_key_to_store(key_path: &Path, key: &[u8; KEY_LEN], store: &dyn KeyStore) -> bool {
    let account = key_fingerprint(key);
    if let Err(err) = store.set(&account, key) {
        eprintln!("[ForgeSSH Vault] Anahtarlık kullanılamadı, anahtar dosyada kalıyor: {err}");
        return false;
    }
    if !matches!(store.get(&account), Ok(Some(saved)) if saved == key) {
        eprintln!("[ForgeSSH Vault] Anahtarlıktaki anahtar doğrulanamadı, anahtar dosyada kalıyor.");
        return false;
    }
    fs::remove_file(key_path).is_ok()
}

fn read_envelope(vault_path: &Path) -> Result<EncryptedVaultEnvelope, String> {
    let raw = fs::read(vault_path)
        .map_err(|e| format!("Şifreli kasa dosyası okunamadı: {e}"))?;
    serde_json::from_slice(&raw).map_err(|e| format!("Şifreli kasa zarfı ayrıştırılamadı: {e}"))
}

fn read_and_decrypt_entries(vault_path: &Path, key: &[u8; KEY_LEN]) -> Result<Vec<VaultEntry>, String> {
    let envelope = read_envelope(vault_path)?;

    if envelope.version != 1 {
        return Err(format!("Desteklenmeyen kasa sürümü: {}", envelope.version));
    }

    let expected_fp = key_fingerprint(key);
    if envelope.key_fingerprint != expected_fp {
        return Err("Cihaz anahtarı kasa dosyasıyla eşleşmiyor.".to_string());
    }

    let nonce_bytes = BASE64
        .decode(&envelope.nonce_b64)
        .map_err(|e| format!("Geçersiz nonce kodlaması: {e}"))?;
    if nonce_bytes.len() != NONCE_LEN {
        return Err("Geçersiz AES-GCM nonce uzunluğu.".to_string());
    }

    let ciphertext = BASE64
        .decode(&envelope.ciphertext_b64)
        .map_err(|e| format!("Geçersiz şifreli veri kodlaması: {e}"))?;

    let cipher = Aes256Gcm::new_from_slice(key)
        .map_err(|e| format!("AES-256-GCM başlatılamadı: {e}"))?;
    let nonce = Nonce::from_slice(&nonce_bytes);

    let plaintext = cipher
        .decrypt(
            nonce,
            Payload {
                msg: &ciphertext,
                aad: VAULT_AAD,
            },
        )
        .map_err(|_| "Kasa şifresi çözülemedi (bütünlük doğrulaması başarısız).".to_string())?;

    let parsed: VaultPlaintext = serde_json::from_slice(&plaintext)
        .map_err(|e| format!("Çözülen kasa JSON verisi okunamadı: {e}"))?;
    Ok(parsed.entries)
}

fn key_fingerprint(key: &[u8; KEY_LEN]) -> String {
    let digest = Sha256::digest(key);
    BASE64.encode(&digest[..8])
}

fn write_restricted_new_file(path: &Path, content: &[u8]) -> Result<(), String> {
    #[cfg(unix)]
    {
        use std::io::Write;
        use std::os::unix::fs::OpenOptionsExt;

        let mut file = fs::OpenOptions::new()
            .write(true)
            .create_new(true)
            .mode(0o600)
            .open(path)
            .map_err(|e| format!("Kısıtlı dosya oluşturulamadı ({}): {e}", path.display()))?;
        file.write_all(content)
            .map_err(|e| format!("Kısıtlı dosyaya yazılamadı ({}): {e}", path.display()))?;
        ensure_owner_only_permissions(path)?;
        Ok(())
    }
    #[cfg(not(unix))]
    {
        fs::write(path, content)
            .map_err(|e| format!("Dosyaya yazılamadı ({}): {e}", path.display()))
    }
}

fn write_restricted_file(path: &Path, content: &[u8]) -> Result<(), String> {
    #[cfg(unix)]
    {
        use std::io::Write;
        use std::os::unix::fs::OpenOptionsExt;

        let mut file = fs::OpenOptions::new()
            .write(true)
            .create(true)
            .truncate(true)
            .mode(0o600)
            .open(path)
            .map_err(|e| format!("Dosya açılamadı ({}): {e}", path.display()))?;
        file.write_all(content)
            .map_err(|e| format!("Dosyaya yazılamadı ({}): {e}", path.display()))?;
        ensure_owner_only_permissions(path)?;
        Ok(())
    }
    #[cfg(not(unix))]
    {
        fs::write(path, content)
            .map_err(|e| format!("Dosyaya yazılamadı ({}): {e}", path.display()))
    }
}

fn ensure_owner_only_permissions(path: &Path) -> Result<(), String> {
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let perms = fs::Permissions::from_mode(0o600);
        fs::set_permissions(path, perms)
            .map_err(|e| format!("Dosya izinleri 0600 yapılamadı ({}): {e}", path.display()))?;
    }
    let _ = path;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_vault_dir(label: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("forgessh-vault-test-{label}-{}", Uuid::new_v4()));
        fs::create_dir_all(&dir).expect("geçici test dizini oluşturulabilmeli");
        dir
    }

    #[test]
    fn round_trip_encrypt_decrypt_and_crud() {
        let dir = temp_vault_dir("roundtrip");

        let mut vault = LocalVault::load_or_init_at(dir.clone()).expect("kasa başlatılabilmeli");
        let initial = vault.list_profiles();
        assert!(initial.is_empty());

        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let key_mode = fs::metadata(dir.join(KEY_FILE_NAME))
                .expect("anahtar dosyası bulunmalı")
                .permissions()
                .mode()
                & 0o777;
            assert_eq!(key_mode, 0o600);
        }

        let created = vault
            .save_server(VaultServerInput {
                id: None,
                name: "staging-de-03".to_string(),
                host: "192.168.50.10".to_string(),
                port: 2222,
                username: "deploy".to_string(),
                auth_kind: SshAuthKind::Password,
                server_type: ServerType::Auto,
                private_key_path: None,
                password: Some("CokGizliParola!42".to_string()),
                sudo_password: None,
            })
            .expect("yeni sunucu kaydedilebilmeli");

        // Diskteki şifreli dosyada düz metin sırların geçmediğini doğrula.
        let encrypted_disk = fs::read_to_string(dir.join(VAULT_FILE_NAME))
            .expect("vault.enc okunabilmeli");
        assert!(!encrypted_disk.contains("CokGizliParola!42"));
        assert!(!encrypted_disk.contains("192.168.50.10"));

        vault.update_server_metadata(
            &created.id,
            "Ubuntu 22.04".to_string(),
            "x86_64".to_string(),
            8192,
            2048,
            true,
            false,
        );

        // Diskten yeniden yükleyip round-trip çözümlemeyi doğrula.
        let mut reloaded = LocalVault::load_or_init_at(dir.clone()).expect("kasa yeniden yüklenebilmeli");
        let profiles = reloaded.list_profiles();
        assert_eq!(profiles.len(), 1);
        let found = profiles
            .iter()
            .find(|p| p.id == created.id)
            .expect("kaydedilen profil çözülmüş kasada olmalı");
        assert_eq!(found.os_label, "Ubuntu 22.04");
        assert_eq!(found.ram_total_mb, 8192);
        assert!(found.connected);

        let cfg = reloaded
            .get_connection_config(&created.id)
            .expect("bağlantı yapılandırması okunabilmeli");
        assert_eq!(cfg.host, "192.168.50.10");
        assert_eq!(cfg.port, 2222);
        assert_eq!(cfg.username, "deploy");
        assert_eq!(cfg.password.as_deref(), Some("CokGizliParola!42"));
        assert!(cfg.private_key_path.is_none());

        reloaded
            .delete_server(&created.id)
            .expect("sunucu silinebilmeli");
        let after_delete = LocalVault::load_or_init_at(dir.clone()).expect("silme sonrası yüklenebilmeli");
        assert!(after_delete.list_profiles().is_empty());

        let _ = fs::remove_dir_all(&dir);
    }

    #[derive(Default)]
    struct MemoryKeychain {
        keys: std::cell::RefCell<std::collections::HashMap<String, Vec<u8>>>,
        corrupts: bool,
    }

    impl KeyStore for MemoryKeychain {
        fn get(&self, account: &str) -> Result<Option<Vec<u8>>, String> {
            Ok(self.keys.borrow().get(account).cloned())
        }
        fn set(&self, account: &str, key: &[u8]) -> Result<(), String> {
            let stored = if self.corrupts { vec![0] } else { key.to_vec() };
            self.keys.borrow_mut().insert(account.to_string(), stored);
            Ok(())
        }
    }

    fn sudo_input(id: Option<String>, host: &str, sudo: Option<&str>) -> VaultServerInput {
        VaultServerInput {
            id,
            name: "s".to_string(),
            host: host.to_string(),
            port: 22,
            username: "ops".to_string(),
            auth_kind: SshAuthKind::KeyFile,
            server_type: ServerType::Linux,
            private_key_path: Some("~/.ssh/id".to_string()),
            password: None,
            sudo_password: sudo.map(str::to_string),
        }
    }

    #[test]
    fn existing_key_file_moves_to_keychain_without_losing_servers() {
        let dir = temp_vault_dir("keychain");
        let mut old = LocalVault::load_or_init_at(dir.clone()).unwrap();
        old.save_server(sudo_input(None, "10.0.0.1", None)).unwrap();
        assert!(dir.join(KEY_FILE_NAME).exists());

        let store = MemoryKeychain::default();
        for _ in 0..2 {
            let vault = LocalVault::load_or_init_with_store(dir.clone(), &store).unwrap();
            assert_eq!(vault.list_profiles().len(), 1);
            assert!(vault.status().key_in_keychain);
            assert!(!dir.join(KEY_FILE_NAME).exists());
        }

        // Klasör başka bir cihaza kopyalanırsa (anahtarlık boş) açılmaz, yeni anahtar da üretilmez.
        assert!(LocalVault::load_or_init_with_store(dir.clone(), &MemoryKeychain::default()).is_err());
        assert!(!dir.join(KEY_FILE_NAME).exists());

        // Eski sürüme dönülüp yabancı bir anahtar dosyası oluşsa bile kasa anahtarlıktan açılır.
        fs::write(dir.join(KEY_FILE_NAME), [7u8; KEY_LEN]).unwrap();
        let vault = LocalVault::load_or_init_with_store(dir.clone(), &store).unwrap();
        assert_eq!(vault.list_profiles().len(), 1);
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    #[ignore = "gerçek işletim sistemi anahtarlığına yazar ve kaydını siler"]
    fn real_os_keychain_round_trip() {
        let dir = temp_vault_dir("oskeychain");
        let mut old = LocalVault::load_or_init_at(dir.clone()).unwrap();
        old.save_server(sudo_input(None, "10.0.0.1", Some("gizli"))).unwrap();
        let account = key_fingerprint(&old.key);

        let results: Vec<_> = (0..2)
            .map(|_| {
                LocalVault::load_or_init_with_store(dir.clone(), &OsKeychain)
                    .map(|v| (v.list_profiles().len(), v.status().key_in_keychain))
            })
            .collect();
        let key_file_left = dir.join(KEY_FILE_NAME).exists();
        let _ = fs::remove_dir_all(&dir);
        keyring::Entry::new("com.forgessh.desktop", &account)
            .and_then(|entry| entry.delete_credential())
            .unwrap();

        assert_eq!(results, [Ok((1, true)), Ok((1, true))]);
        assert!(!key_file_left);
    }

    #[test]
    fn key_file_is_kept_when_keychain_cannot_be_trusted() {
        let dir = temp_vault_dir("badkeychain");
        let store = MemoryKeychain {
            corrupts: true,
            ..Default::default()
        };
        for _ in 0..2 {
            let vault = LocalVault::load_or_init_with_store(dir.clone(), &store).unwrap();
            assert!(!vault.status().key_in_keychain);
            assert!(dir.join(KEY_FILE_NAME).exists());
        }
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn sudo_password_is_kept_cleared_and_never_sent_to_another_host() {
        let dir = temp_vault_dir("sudo");
        let mut vault = LocalVault::load_or_init_at(dir.clone()).unwrap();
        let id = vault
            .save_server(sudo_input(None, "10.0.0.1", Some("gizli")))
            .unwrap()
            .id;
        let sudo = |v: &LocalVault| v.get_connection_config(&id).unwrap().sudo_password;
        assert_eq!(sudo(&vault).as_deref(), Some("gizli"));
        assert!(!serde_json::to_string(&vault.list_profiles()).unwrap().contains("gizli"));

        vault.save_server(sudo_input(Some(id.clone()), "10.0.0.1", None)).unwrap();
        assert_eq!(sudo(&vault).as_deref(), Some("gizli"));
        vault.save_server(sudo_input(Some(id.clone()), "10.0.0.2", None)).unwrap();
        assert_eq!(sudo(&vault), None);
        vault.save_server(sudo_input(Some(id.clone()), "10.0.0.2", Some("yeni"))).unwrap();
        let cleared = vault.save_server(sudo_input(Some(id.clone()), "10.0.0.2", Some(""))).unwrap();
        assert!(!cleared.sudo_password_configured);
        assert_eq!(sudo(&vault), None);
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn wrong_key_fails_decryption() {
        let dir = temp_vault_dir("wrongkey");
        let _ = LocalVault::load_or_init_at(dir.clone()).expect("kasa başlatılabilmeli");

        let mut other_key = [0u8; KEY_LEN];
        OsRng.fill_bytes(&mut other_key);
        fs::write(dir.join(KEY_FILE_NAME), &other_key).expect("sahte anahtar yazılabilmeli");

        let res = LocalVault::load_or_init_at(dir.clone());
        assert!(res.is_err());

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn migrates_legacy_vault_preserving_servers_and_credentials() {
        let legacy_dir = temp_vault_dir("legacy");
        let target_dir = temp_vault_dir("target");

        let mut legacy = LocalVault::load_or_init_at(legacy_dir.clone()).expect("eski kasa başlatılabilmeli");
        let created = legacy
            .save_server(VaultServerInput {
                id: None,
                name: "prod-migrated".to_string(),
                host: "192.168.10.25".to_string(),
                port: 2222,
                username: "admin".to_string(),
                auth_kind: SshAuthKind::Password,
                server_type: ServerType::Auto,
                private_key_path: None,
                password: Some("SuperSecret!99".to_string()),
                sudo_password: None,
            })
            .expect("sunucu eski kasaya kaydedilebilmeli");

        migrate_legacy_vault_if_needed(&legacy_dir, &target_dir);

        let migrated = LocalVault::load_or_init_at(target_dir.clone()).expect("taşınan kasa yüklenebilmeli");
        let profiles = migrated.list_profiles();
        assert_eq!(profiles.len(), 1);
        assert_eq!(profiles[0].id, created.id);
        assert_eq!(profiles[0].name, "prod-migrated");

        let cfg = migrated
            .get_connection_config(&created.id)
            .expect("bağlantı bilgisi taşınmış olmalı");
        assert_eq!(cfg.password.as_deref(), Some("SuperSecret!99"));

        let _ = fs::remove_dir_all(&legacy_dir);
        let _ = fs::remove_dir_all(&target_dir);
    }

    #[test]
    fn legacy_vault_entry_without_server_type_defaults_to_auto_and_edit_preserves_password() {
        let legacy_json = r#"{
            "id": "srv-old",
            "name": "legacy-ubuntu",
            "host": "10.0.0.1",
            "port": 22,
            "username": "ubuntu",
            "authKind": "password",
            "osLabel": "Ubuntu 22.04",
            "arch": "x86_64",
            "ramTotalMb": 4096,
            "swapTotalMb": 1024,
            "connected": false
        }"#;
        let profile: ServerProfile =
            serde_json::from_str(legacy_json).expect("eski profil serileştirmeden dönmeli");
        assert_eq!(profile.server_type, ServerType::Auto);
        assert!(!profile.is_termux);

        let dir = temp_vault_dir("preserve-secret");
        let mut vault = LocalVault::load_or_init_at(dir.clone()).expect("kasa başlatılabilmeli");
        let created = vault
            .save_server(VaultServerInput {
                id: None,
                name: "poco".to_string(),
                host: "192.168.1.44".to_string(),
                port: 22,
                username: "u0_a253".to_string(),
                auth_kind: SshAuthKind::Password,
                server_type: ServerType::Auto,
                private_key_path: None,
                password: Some("TermuxPass!1".to_string()),
                sudo_password: None,
            })
            .expect("ilk kayıt başarılı olmalı");

        let updated = vault
            .save_server(VaultServerInput {
                id: Some(created.id.clone()),
                name: "poco".to_string(),
                host: "192.168.1.44".to_string(),
                port: 8022,
                username: "u0_a253".to_string(),
                auth_kind: SshAuthKind::Password,
                server_type: ServerType::Termux,
                private_key_path: None,
                password: None,
                sudo_password: None,
            })
            .expect("düzenleme başarılı olmalı");

        assert_eq!(updated.server_type, ServerType::Termux);
        assert!(updated.is_termux);
        assert_eq!(updated.port, 8022);
        let cfg = vault
            .get_connection_config(&created.id)
            .expect("bağlantı bilgisi okunmalı");
        assert_eq!(cfg.server_type, ServerType::Termux);
        assert_eq!(cfg.password.as_deref(), Some("TermuxPass!1"));

        let reverted = vault
            .save_server(VaultServerInput {
                id: Some(created.id.clone()),
                name: "poco".to_string(),
                host: "192.168.1.44".to_string(),
                port: 8022,
                username: "u0_a253".to_string(),
                auth_kind: SshAuthKind::Password,
                server_type: ServerType::Auto,
                private_key_path: None,
                password: Some(String::new()),
                sudo_password: None,
            })
            .expect("Auto dönüşü başarılı olmalı");
        assert!(!reverted.is_termux);
        let cfg2 = vault
            .get_connection_config(&created.id)
            .expect("bağlantı bilgisi korunmalı");
        assert_eq!(cfg2.password.as_deref(), Some("TermuxPass!1"));

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn aapanel_api_key_is_encrypted_and_never_leaked_in_profile_and_tofu_is_immutable() {
        let dir = temp_vault_dir("aapanel-tofu");
        let mut vault = LocalVault::load_or_init_at(dir.clone()).expect("kasa başlatılabilmeli");
        let srv = vault
            .save_server(VaultServerInput {
                id: None,
                name: "panel-srv".to_string(),
                host: "203.0.113.10".to_string(),
                port: 22,
                username: "root".to_string(),
                auth_kind: SshAuthKind::Password,
                server_type: ServerType::Linux,
                private_key_path: None,
                password: Some("ssh-pass".to_string()),
                sudo_password: None,
            })
            .expect("sunucu kaydedilmeli");

        let api_secret = "aaPanelSuperSecretTokenXYZ987";
        vault
            .save_aapanel_credentials(&srv.id, Some(api_secret.to_string()), Some(7800), Some(true))
            .expect("aaPanel sırrı kaydedilmeli");

        let disk = fs::read_to_string(dir.join(VAULT_FILE_NAME)).expect("vault.enc okunmalı");
        assert!(!disk.contains(api_secret), "API anahtarı düz metin yazılmamalı");

        let profiles = vault.list_profiles();
        let profile_json = serde_json::to_string(&profiles).expect("profil JSON'a dönmeli");
        assert!(!profile_json.contains(api_secret), "API anahtarı profile sızmamalı");
        assert!(profiles[0].aapanel_api_configured);
        assert_eq!(profiles[0].aapanel_port, Some(7800));
        assert_eq!(profiles[0].aapanel_use_tls, Some(true));

        let (loaded_key, port, tls) = vault
            .get_aapanel_credentials(&srv.id)
            .expect("sır okunmalı");
        assert_eq!(loaded_key.as_deref(), Some(api_secret));
        assert_eq!(port, Some(7800));
        assert_eq!(tls, Some(true));

        let fp1 = "SHA256:Nh0Me49Zh9fDw/VYUfq43IJmI1T+XrjiYONPND8GzaM";
        vault
            .set_host_key_fingerprint(&srv.id, fp1)
            .expect("ilk TOFU sabitlenmeli");
        vault
            .set_host_key_fingerprint(&srv.id, fp1)
            .expect("aynı parmak izi kabul edilmeli");
        assert!(vault
            .set_host_key_fingerprint(&srv.id, "SHA256:different")
            .is_err());

        let fp2 = "SHA256:r8FgKp8Hum7vQObV4VhwMJIPDNCJ0U8UfoYRQDXpFYE";
        assert!(vault.replace_host_key_fingerprint(&srv.id, "").is_err());
        assert!(vault.replace_host_key_fingerprint(&srv.id, "SHA256:").is_err());
        assert!(vault.replace_host_key_fingerprint("yok", fp2).is_err());
        vault
            .replace_host_key_fingerprint(&srv.id, fp2)
            .expect("onaylanan yeni anahtar sabitlenmeli");
        assert_eq!(
            vault
                .get_connection_config(&srv.id)
                .unwrap()
                .expected_host_key_fingerprint
                .as_deref(),
            Some(fp2)
        );

        vault
            .clear_aapanel_credentials(&srv.id)
            .expect("aaPanel kimliği temizlenmeli");
        let (cleared_key, _, _) = vault.get_aapanel_credentials(&srv.id).unwrap();
        assert!(cleared_key.is_none());
        assert!(!vault.list_profiles()[0].aapanel_api_configured);

        let reloaded = LocalVault::load_or_init_at(dir.clone()).expect("yeniden yüklenmeli");
        assert_eq!(
            reloaded.list_profiles()[0]
                .ssh_host_key_fingerprint
                .as_deref(),
            Some(fp2)
        );
        assert!(!reloaded.list_profiles()[0].aapanel_api_configured);

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn legacy_vault_entry_without_secrets_deserializes_cleanly() {
        let entry_json = r#"{
            "profile": {
                "id": "srv-legacy",
                "name": "old",
                "host": "10.0.0.5",
                "port": 22,
                "username": "root",
                "authKind": "password",
                "osLabel": "Ubuntu 22.04",
                "arch": "x86_64",
                "ramTotalMb": 2048,
                "swapTotalMb": 0,
                "connected": false
            },
            "privateKeyPath": null,
            "password": "pw"
        }"#;
        let entry: VaultEntry =
            serde_json::from_str(entry_json).expect("secrets alanı olmayan eski kayıt açılmalı");
        assert!(entry.secrets.aapanel_api_key.is_none());
        assert!(entry.profile.ssh_host_key_fingerprint.is_none());
        assert!(!entry.profile.aapanel_api_configured);
    }
}
