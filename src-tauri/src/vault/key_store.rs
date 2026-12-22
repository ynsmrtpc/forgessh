//! Kasa anahtarının saklandığı yer: işletim sistemi anahtarlığı (Windows Kimlik Bilgisi Yöneticisi,
//! macOS Anahtar Zinciri, Linux Secret Service).

const SERVICE: &str = "com.forgessh.desktop";

/// Hesap adı anahtarın parmak izidir; farklı kasaların anahtarları birbirinin üzerine yazılamaz.
pub trait KeyStore {
    fn get(&self, account: &str) -> Result<Option<Vec<u8>>, String>;
    fn set(&self, account: &str, key: &[u8]) -> Result<(), String>;
}

pub struct OsKeychain;

impl OsKeychain {
    fn entry(account: &str) -> Result<keyring::Entry, String> {
        keyring::Entry::new(SERVICE, account).map_err(|e| e.to_string())
    }
}

impl KeyStore for OsKeychain {
    fn get(&self, account: &str) -> Result<Option<Vec<u8>>, String> {
        match Self::entry(account)?.get_secret() {
            Ok(secret) => Ok(Some(secret)),
            Err(keyring::Error::NoEntry) => Ok(None),
            Err(err) => Err(err.to_string()),
        }
    }

    fn set(&self, account: &str, key: &[u8]) -> Result<(), String> {
        Self::entry(account)?
            .set_secret(key)
            .map_err(|e| e.to_string())
    }
}

/// Anahtarlığı olmayan ortamlar ve testler için; anahtar dosyada kalır.
pub struct NoKeychain;

impl KeyStore for NoKeychain {
    fn get(&self, _account: &str) -> Result<Option<Vec<u8>>, String> {
        Err("Anahtarlık kullanılamıyor".to_string())
    }

    fn set(&self, _account: &str, _key: &[u8]) -> Result<(), String> {
        Err("Anahtarlık kullanılamıyor".to_string())
    }
}
