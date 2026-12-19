use std::collections::HashMap;
use std::path::Path;
use std::sync::{Mutex, OnceLock};
use std::time::Duration;

use reqwest::header::{ACCEPT, USER_AGENT};
use reqwest::redirect::Policy;
use reqwest::StatusCode;
use serde::Deserialize;
use sha2::{Digest, Sha256};
use tokio::io::AsyncWriteExt;

use crate::models::{AppUpdateCheck, AppUpdateInstallResult, AppUpdateProgressEvent};

const GITHUB_OWNER: &str = "ynsmrtpc";
const GITHUB_REPO: &str = "forgessh";
const CURRENT_APP_VERSION: &str = env!("CARGO_PKG_VERSION");

#[derive(Debug, Clone, Deserialize)]
pub struct GithubAsset {
    pub name: String,
    pub browser_download_url: String,
    pub size: u64,
    #[serde(default)]
    pub digest: Option<String>,
}

fn known_asset_digests() -> &'static Mutex<HashMap<String, String>> {
    static DIGESTS: OnceLock<Mutex<HashMap<String, String>>> = OnceLock::new();
    DIGESTS.get_or_init(|| Mutex::new(HashMap::new()))
}

fn parse_sha256_digest(raw: &str) -> Option<String> {
    let hex = raw.trim().strip_prefix("sha256:")?.trim();
    if hex.len() == 64 && hex.bytes().all(|b| b.is_ascii_hexdigit()) {
        Some(hex.to_ascii_lowercase())
    } else {
        None
    }
}

fn bytes_to_hex(bytes: &[u8]) -> String {
    let mut out = String::with_capacity(bytes.len() * 2);
    for b in bytes {
        use std::fmt::Write;
        let _ = write!(&mut out, "{b:02x}");
    }
    out
}

fn github_redirect_policy() -> Policy {
    Policy::custom(|attempt| {
        if attempt.previous().len() >= 10 {
            return attempt.error("Çok fazla yönlendirme (maksimum 10).");
        }
        let next_url = attempt.url().as_str();
        if let Err(err) = validate_download_url(next_url) {
            return attempt.error(err);
        }
        attempt.follow()
    })
}

#[derive(Debug, Deserialize)]
struct GithubRelease {
    tag_name: String,
    name: Option<String>,
    body: Option<String>,
    published_at: Option<String>,
    html_url: String,
    #[serde(default)]
    assets: Vec<GithubAsset>,
}

/// Derleme sırasında gömülen uygulama sürümünü (`Cargo.toml`) döndürür.
pub fn current_version() -> String {
    CURRENT_APP_VERSION.to_string()
}

#[derive(Debug, PartialEq, Eq)]
struct ParsedSemver {
    major: u64,
    minor: u64,
    patch: u64,
    prerelease: Option<String>,
}

fn parse_semver(raw: &str) -> Option<ParsedSemver> {
    let trimmed = raw.trim().trim_start_matches(['v', 'V']);
    if trimmed.is_empty() {
        return None;
    }

    let without_build = trimmed.split('+').next().unwrap_or(trimmed);
    let (core, prerelease) = match without_build.split_once('-') {
        Some((c, pre)) => (c, Some(pre.to_string()).filter(|s| !s.is_empty())),
        None => (without_build, None),
    };

    let mut parts = core.split('.');
    let major = parts.next()?.parse::<u64>().ok()?;
    let minor = parts.next().unwrap_or("0").parse::<u64>().ok()?;
    let patch = parts.next().unwrap_or("0").parse::<u64>().ok()?;

    Some(ParsedSemver {
        major,
        minor,
        patch,
        prerelease,
    })
}

/// `latest` sürümünün `current` sürümünden daha yeni olup olmadığını semver kurallarıyla kontrol eder.
pub fn is_newer_version(current: &str, latest: &str) -> bool {
    let (Some(cur), Some(lat)) = (parse_semver(current), parse_semver(latest)) else {
        return false;
    };

    let cur_tuple = (cur.major, cur.minor, cur.patch);
    let lat_tuple = (lat.major, lat.minor, lat.patch);
    if lat_tuple != cur_tuple {
        return lat_tuple > cur_tuple;
    }

    match (cur.prerelease, lat.prerelease) {
        (Some(_), None) => true,
        (Some(c_pre), Some(l_pre)) => l_pre > c_pre,
        _ => false,
    }
}

fn arch_score(name_lower: &str, arch: &str) -> i32 {
    let is_arm = arch == "aarch64";
    let has_arm = name_lower.contains("aarch64") || name_lower.contains("arm64");
    let has_x64 = name_lower.contains("x86_64")
        || name_lower.contains("x64")
        || name_lower.contains("amd64");
    let has_universal = name_lower.contains("universal");

    if has_universal {
        return 3;
    }
    if is_arm {
        if has_arm {
            4
        } else if has_x64 {
            -2
        } else {
            1
        }
    } else if has_x64 {
        4
    } else if has_arm {
        -2
    } else {
        1
    }
}

/// GitHub Release ekleri arasından mevcut işletim sistemi ve mimari için en uygun kurulum paketini seçer.
pub fn select_release_asset<'a>(
    assets: &'a [GithubAsset],
    os: &str,
    arch: &str,
) -> Option<&'a GithubAsset> {
    let mut best: Option<(i32, &'a GithubAsset)> = None;

    for asset in assets {
        let lower = asset.name.to_ascii_lowercase();
        if lower.ends_with(".sig")
            || lower.ends_with(".blockmap")
            || lower.ends_with(".sha256")
            || lower.ends_with(".txt")
        {
            continue;
        }

        let base_score: Option<i32> = match os {
            "windows" => {
                if lower.contains("uninstall") {
                    None
                } else if lower.ends_with("-setup.exe") || lower.ends_with("_setup.exe") {
                    Some(300)
                } else if lower.ends_with(".exe") {
                    Some(220)
                } else if lower.ends_with(".msi") {
                    Some(150)
                } else {
                    None
                }
            }
            "macos" => {
                if lower.ends_with(".dmg") {
                    Some(300)
                } else if lower.ends_with(".app.tar.gz") || lower.ends_with(".tar.gz") {
                    Some(180)
                } else {
                    None
                }
            }
            "linux" => {
                if lower.ends_with(".appimage") {
                    Some(300)
                } else if lower.ends_with(".deb") {
                    Some(200)
                } else if lower.ends_with(".rpm") {
                    Some(120)
                } else {
                    None
                }
            }
            _ => None,
        };

        let Some(score_base) = base_score else {
            continue;
        };

        let total_score = score_base + arch_score(&lower, arch) * 10;
        if best.is_none_or(|(best_score, _)| total_score > best_score) {
            best = Some((total_score, asset));
        }
    }

    best.map(|(_, asset)| asset)
}

/// İndirme URL'sinin yalnızca HTTPS üzerinden resmi GitHub alan adlarına işaret ettiğini doğrular.
pub fn validate_download_url(raw_url: &str) -> Result<(), String> {
    let parsed = reqwest::Url::parse(raw_url.trim())
        .map_err(|e| format!("Geçersiz güncelleme indirme adresi: {e}"))?;

    if parsed.scheme() != "https" {
        return Err("Güvenlik nedeniyle yalnızca HTTPS indirme adreslerine izin verilir.".to_string());
    }

    let host = parsed
        .host_str()
        .map(|h| h.to_ascii_lowercase())
        .ok_or_else(|| "İndirme adresinde geçerli alan adı bulunamadı.".to_string())?;

    let allowed = host == "github.com"
        || host.ends_with(".github.com")
        || host == "githubusercontent.com"
        || host.ends_with(".githubusercontent.com");

    if !allowed {
        return Err(format!(
            "Güvenilmeyen güncelleme kaynağı ({host}): yalnızca github.com adreslerine izin verilir."
        ));
    }

    Ok(())
}

/// Yalnızca resmi GitHub depo sayfalarının tarayıcıda açılmasına izin verir.
pub fn validate_release_page_url(raw_url: &str) -> Result<(), String> {
    let parsed = reqwest::Url::parse(raw_url.trim())
        .map_err(|e| format!("Geçersiz sürüm sayfası adresi: {e}"))?;
    if parsed.scheme() != "https" {
        return Err("Yalnızca HTTPS adresleri açılabilir.".to_string());
    }
    let host = parsed
        .host_str()
        .map(|h| h.to_ascii_lowercase())
        .unwrap_or_default();
    if host != "github.com" {
        return Err(format!("Yalnızca github.com sürüm sayfaları açılabilir ({host})."));
    }
    let expected_prefix = format!("/{GITHUB_OWNER}/{GITHUB_REPO}");
    let path = parsed.path();
    if path != expected_prefix && !path.starts_with(&format!("{expected_prefix}/")) {
        return Err("Sürüm adresi resmi ForgeSSH deposuna ait değil.".to_string());
    }
    Ok(())
}

/// Resmi ForgeSSH GitHub sürüm sayfasını varsayılan tarayıcıda açar.
pub fn open_release_url(raw_url: &str) -> Result<(), String> {
    validate_release_page_url(raw_url)?;
    let url = raw_url.trim();

    #[cfg(target_os = "macos")]
    {
        std::process::Command::new("open")
            .arg(url)
            .spawn()
            .map_err(|e| format!("Tarayıcı açılamadı: {e}"))?;
        return Ok(());
    }

    #[cfg(target_os = "linux")]
    {
        std::process::Command::new("xdg-open")
            .arg(url)
            .spawn()
            .map_err(|e| format!("Tarayıcı açılamadı: {e}"))?;
        return Ok(());
    }

    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        std::process::Command::new("rundll32.exe")
            .args(["url.dll,FileProtocolHandler", url])
            .creation_flags(CREATE_NO_WINDOW)
            .spawn()
            .map_err(|e| format!("Tarayıcı açılamadı: {e}"))?;
        return Ok(());
    }

    #[cfg(not(any(target_os = "macos", target_os = "linux", target_os = "windows")))]
    {
        let _ = url;
        Err("Bu platformda tarayıcı otomatik açılamıyor.".to_string())
    }
}

/// İndirilecek dosya adının dizin geçişi veya geçersiz karakter içermediğini doğrular.
pub fn sanitize_asset_filename(name: &str) -> Result<String, String> {
    let trimmed = name.trim();
    if trimmed.is_empty() {
        return Err("Güncelleme dosya adı boş olamaz.".to_string());
    }
    if trimmed.starts_with('.')
        || trimmed.contains('/')
        || trimmed.contains('\\')
        || trimmed.contains("..")
        || trimmed.chars().any(|c| c.is_control())
    {
        return Err(format!("Geçersiz güncelleme dosya adı: {trimmed}"));
    }
    Ok(trimmed.to_string())
}

fn can_auto_install_asset(asset_name: Option<&str>) -> bool {
    let Some(name) = asset_name else {
        return false;
    };
    let lower = name.to_ascii_lowercase();

    #[cfg(target_os = "windows")]
    {
        lower.ends_with(".exe") || lower.ends_with(".msi")
    }

    #[cfg(target_os = "linux")]
    {
        lower.ends_with(".appimage") && std::env::var_os("APPIMAGE").is_some()
    }

    #[cfg(not(any(target_os = "windows", target_os = "linux")))]
    {
        let _ = lower;
        false
    }
}

/// GitHub Releases üzerindeki en güncel yayınlanmış sürümü kontrol eder.
pub async fn check_for_update() -> Result<AppUpdateCheck, String> {
    let current = current_version();
    let platform = format!("{}/{}", std::env::consts::OS, std::env::consts::ARCH);
    let url = format!("https://api.github.com/repos/{GITHUB_OWNER}/{GITHUB_REPO}/releases/latest");

    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(20))
        .build()
        .map_err(|e| format!("HTTP istemcisi başlatılamadı: {e}"))?;

    let response = client
        .get(&url)
        .header(USER_AGENT, format!("ForgeSSH/{current}"))
        .header(ACCEPT, "application/vnd.github+json")
        .send()
        .await
        .map_err(|e| format!("GitHub Releases bağlantısı başarısız: {e}"))?;

    if response.status() == StatusCode::NOT_FOUND {
        return Ok(AppUpdateCheck {
            current_version: current.clone(),
            latest_version: current,
            update_available: false,
            release_name: "Yayınlanmış sürüm bulunamadı".to_string(),
            release_notes: String::new(),
            published_at: None,
            release_url: format!("https://github.com/{GITHUB_OWNER}/{GITHUB_REPO}/releases"),
            asset_name: None,
            asset_download_url: None,
            asset_size_bytes: None,
            platform,
            can_auto_install: false,
        });
    }

    if response.status() == StatusCode::FORBIDDEN || response.status() == StatusCode::TOO_MANY_REQUESTS {
        return Err(
            "GitHub API istek sınırı aşıldı. Lütfen birkaç dakika sonra tekrar deneyin.".to_string(),
        );
    }

    if !response.status().is_success() {
        return Err(format!(
            "GitHub Releases yanıt hatası (HTTP {}).",
            response.status().as_u16()
        ));
    }

    let release: GithubRelease = response
        .json()
        .await
        .map_err(|e| format!("GitHub sürüm yanıtı ayrıştırılamadı: {e}"))?;

    let latest_version = release
        .tag_name
        .trim()
        .trim_start_matches(['v', 'V'])
        .to_string();
    let update_available = is_newer_version(&current, &latest_version);

    let selected_asset = select_release_asset(
        &release.assets,
        std::env::consts::OS,
        std::env::consts::ARCH,
    );

    let asset_name = selected_asset.map(|a| a.name.clone());
    if let Some(asset) = selected_asset {
        if let Some(hex) = asset.digest.as_deref().and_then(parse_sha256_digest) {
            if let Ok(mut map) = known_asset_digests().lock() {
                map.insert(asset.browser_download_url.trim().to_string(), hex);
            }
        }
    }
    let can_auto_install = can_auto_install_asset(asset_name.as_deref());

    Ok(AppUpdateCheck {
        current_version: current,
        latest_version: latest_version.clone(),
        update_available,
        release_name: release
            .name
            .filter(|s| !s.trim().is_empty())
            .unwrap_or_else(|| format!("v{latest_version}")),
        release_notes: release.body.unwrap_or_default(),
        published_at: release.published_at,
        release_url: release.html_url,
        asset_name,
        asset_download_url: selected_asset.map(|a| a.browser_download_url.clone()),
        asset_size_bytes: selected_asset.map(|a| a.size),
        platform,
        can_auto_install,
    })
}

/// Seçilen sürüm dosyasını indirir, canlı ilerleme olaylarını yayar ve işletim sistemine uygun biçimde kurulumu başlatır.
pub async fn download_and_install<F>(
    download_url: &str,
    asset_name: &str,
    mut on_progress: F,
) -> Result<AppUpdateInstallResult, String>
where
    F: FnMut(AppUpdateProgressEvent),
{
    validate_download_url(download_url)?;
    let safe_name = sanitize_asset_filename(asset_name)?;

    let updates_dir = std::env::temp_dir().join("forgessh-updates");
    tokio::fs::create_dir_all(&updates_dir)
        .await
        .map_err(|e| format!("Geçici güncelleme dizini oluşturulamadı: {e}"))?;

    let part_path = updates_dir.join(format!("{safe_name}.part"));
    let final_path = updates_dir.join(&safe_name);

    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(600))
        .redirect(github_redirect_policy())
        .build()
        .map_err(|e| format!("İndirme istemcisi başlatılamadı: {e}"))?;

    let expected_sha256 = known_asset_digests()
        .lock()
        .ok()
        .and_then(|map| map.get(download_url.trim()).cloned());

    let mut response = client
        .get(download_url.trim())
        .header(USER_AGENT, format!("ForgeSSH/{CURRENT_APP_VERSION}"))
        .send()
        .await
        .map_err(|e| {
            let msg = format!("Güncelleme paketi indirilemedi: {e}");
            on_progress(AppUpdateProgressEvent {
                stage: "error".to_string(),
                downloaded_bytes: 0,
                total_bytes: None,
                percent: None,
                message: msg.clone(),
            });
            msg
        })?;

    if !response.status().is_success() {
        let msg = format!(
            "Güncelleme dosyası sunucudan alınamadı (HTTP {}).",
            response.status().as_u16()
        );
        on_progress(AppUpdateProgressEvent {
            stage: "error".to_string(),
            downloaded_bytes: 0,
            total_bytes: None,
            percent: None,
            message: msg.clone(),
        });
        return Err(msg);
    }

    let total_bytes = response.content_length();
    on_progress(AppUpdateProgressEvent {
        stage: "downloading".to_string(),
        downloaded_bytes: 0,
        total_bytes,
        percent: total_bytes.map(|_| 0),
        message: format!("{safe_name} indiriliyor..."),
    });

    let mut file = tokio::fs::File::create(&part_path)
        .await
        .map_err(|e| format!("Geçici kurulum dosyası oluşturulamadı: {e}"))?;

    let mut hasher = Sha256::new();
    let mut downloaded: u64 = 0;
    let mut last_reported_bytes: u64 = 0;
    let mut last_reported_pct: Option<u8> = Some(0);

    loop {
        let chunk_opt = match response.chunk().await {
            Ok(chunk) => chunk,
            Err(err) => {
                let _ = tokio::fs::remove_file(&part_path).await;
                let msg = format!("İndirme akışı kesildi: {err}");
                on_progress(AppUpdateProgressEvent {
                    stage: "error".to_string(),
                    downloaded_bytes: downloaded,
                    total_bytes,
                    percent: last_reported_pct,
                    message: msg.clone(),
                });
                return Err(msg);
            }
        };

        let Some(chunk) = chunk_opt else {
            break;
        };

        if let Err(err) = file.write_all(&chunk).await {
            let _ = tokio::fs::remove_file(&part_path).await;
            let msg = format!("İndirilen paket diske yazılamadı: {err}");
            on_progress(AppUpdateProgressEvent {
                stage: "error".to_string(),
                downloaded_bytes: downloaded,
                total_bytes,
                percent: last_reported_pct,
                message: msg.clone(),
            });
            return Err(msg);
        }

        hasher.update(&chunk);
        downloaded = downloaded.saturating_add(chunk.len() as u64);
        let pct = total_bytes.and_then(|tot| {
            if tot > 0 {
                Some(((downloaded.saturating_mul(100)) / tot).min(100) as u8)
            } else {
                None
            }
        });

        let should_emit = pct != last_reported_pct
            || downloaded.saturating_sub(last_reported_bytes) >= 262_144;
        if should_emit {
            last_reported_bytes = downloaded;
            last_reported_pct = pct;
            on_progress(AppUpdateProgressEvent {
                stage: "downloading".to_string(),
                downloaded_bytes: downloaded,
                total_bytes,
                percent: pct,
                message: format!("{safe_name} indiriliyor..."),
            });
        }
    }

    if let Err(err) = file.flush().await {
        let _ = tokio::fs::remove_file(&part_path).await;
        return Err(format!("İndirilen dosya tamamlanamadı: {err}"));
    }
    drop(file);

    if let Some(expected_hex) = expected_sha256 {
        let actual_hex = bytes_to_hex(&hasher.finalize());
        if actual_hex != expected_hex {
            let _ = tokio::fs::remove_file(&part_path).await;
            let msg = format!(
                "SHA-256 doğrulaması başarısız (beklenen: {expected_hex}, alınan: {actual_hex}). Güncelleme dosyası güvenlik nedeniyle silindi."
            );
            on_progress(AppUpdateProgressEvent {
                stage: "error".to_string(),
                downloaded_bytes: downloaded,
                total_bytes,
                percent: last_reported_pct,
                message: msg.clone(),
            });
            return Err(msg);
        }
    }

    if final_path.exists() {
        let _ = tokio::fs::remove_file(&final_path).await;
    }
    tokio::fs::rename(&part_path, &final_path)
        .await
        .map_err(|e| format!("İndirilen dosya taşınamadı: {e}"))?;

    on_progress(AppUpdateProgressEvent {
        stage: "installing".to_string(),
        downloaded_bytes: downloaded,
        total_bytes,
        percent: Some(100),
        message: format!("{safe_name} kurulumu başlatılıyor..."),
    });

    let install_result = match launch_update_installer(&final_path, &updates_dir) {
        Ok(res) => res,
        Err(err) => {
            on_progress(AppUpdateProgressEvent {
                stage: "error".to_string(),
                downloaded_bytes: downloaded,
                total_bytes,
                percent: Some(100),
                message: err.clone(),
            });
            return Err(err);
        }
    };

    on_progress(AppUpdateProgressEvent {
        stage: if install_result.will_exit {
            "restarting".to_string()
        } else {
            "done".to_string()
        },
        downloaded_bytes: downloaded,
        total_bytes,
        percent: Some(100),
        message: install_result.message.clone(),
    });

    Ok(install_result)
}

fn launch_update_installer(
    installer_path: &Path,
    updates_dir: &Path,
) -> Result<AppUpdateInstallResult, String> {
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;

        let current_exe = std::env::current_exe()
            .map_err(|e| format!("Mevcut uygulama yolu okunamadı: {e}"))?;
        let current_pid = std::process::id();

        let installer_str = installer_path.to_string_lossy().replace('\'', "''");
        let exe_str = current_exe.to_string_lossy().replace('\'', "''");
        let is_msi = installer_path
            .extension()
            .and_then(|ext| ext.to_str())
            .is_some_and(|ext| ext.eq_ignore_ascii_case("msi"));

        let install_block = if is_msi {
            format!(
                "$proc = Start-Process -FilePath 'msiexec.exe' -ArgumentList @('/i', '{installer_str}', '/passive', '/norestart') -Wait -PassThru\n"
            )
        } else {
            format!(
                "$proc = Start-Process -FilePath '{installer_str}' -ArgumentList '/S' -Wait -PassThru\n\
                 if ($proc.ExitCode -ne 0) {{\n\
                   Start-Process -FilePath '{installer_str}' -Wait\n\
                 }}\n"
            )
        };

        let ps_script = format!(
            "$ErrorActionPreference = 'SilentlyContinue'\n\
             $targetPid = {current_pid}\n\
             for ($i = 0; $i -lt 60; $i++) {{\n\
               if (-not (Get-Process -Id $targetPid -ErrorAction SilentlyContinue)) {{ break }}\n\
               Start-Sleep -Milliseconds 500\n\
             }}\n\
             {install_block}\
             if (Test-Path '{exe_str}') {{\n\
               Start-Process -FilePath '{exe_str}'\n\
             }}\n"
        );

        let script_path = updates_dir.join("apply-update.ps1");
        std::fs::write(&script_path, ps_script)
            .map_err(|e| format!("Güncelleme betiği yazılamadı: {e}"))?;

        std::process::Command::new("powershell.exe")
            .args([
                "-NoProfile",
                "-NonInteractive",
                "-WindowStyle",
                "Hidden",
                "-ExecutionPolicy",
                "Bypass",
                "-File",
            ])
            .arg(&script_path)
            .creation_flags(CREATE_NO_WINDOW)
            .spawn()
            .map_err(|e| format!("Güncelleme yükleyicisi başlatılamadı: {e}"))?;

        Ok(AppUpdateInstallResult {
            mode: "auto_restart".to_string(),
            file_path: installer_path.display().to_string(),
            message: "Güncelleme indirildi. Uygulama kapanıyor, yeni sürüm kurulup otomatik yeniden başlatılacak.".to_string(),
            will_exit: true,
        })
    }

    #[cfg(target_os = "macos")]
    {
        let _ = updates_dir;
        std::process::Command::new("open")
            .arg(installer_path)
            .spawn()
            .map_err(|e| format!("Güncelleme paketi açılamadı: {e}"))?;

        Ok(AppUpdateInstallResult {
            mode: "opened_package".to_string(),
            file_path: installer_path.display().to_string(),
            message: "Disk kalıbı (.dmg) açıldı. ForgeSSH simgesini Applications klasörüne sürükleyerek güncellemeyi tamamlayın.".to_string(),
            will_exit: false,
        })
    }

    #[cfg(target_os = "linux")]
    {
        use std::os::unix::fs::PermissionsExt;
        let _ = updates_dir;
        let is_appimage_asset = installer_path
            .extension()
            .and_then(|ext| ext.to_str())
            .is_some_and(|ext| ext.eq_ignore_ascii_case("appimage"));

        if is_appimage_asset {
            if let Some(appimage_env) = std::env::var_os("APPIMAGE") {
                let target_appimage = std::path::PathBuf::from(&appimage_env);
                if let Some(target_dir) = target_appimage.parent() {
                    let staging_path = target_dir.join(".forgessh-update.AppImage.tmp");
                    std::fs::copy(installer_path, &staging_path)
                        .map_err(|e| format!("AppImage kopyalanamadı: {e}"))?;
                    std::fs::set_permissions(&staging_path, std::fs::Permissions::from_mode(0o755))
                        .map_err(|e| format!("AppImage çalıştırma izni ayarlanamadı: {e}"))?;
                    std::fs::rename(&staging_path, &target_appimage)
                        .map_err(|e| format!("AppImage güncellenemedi: {e}"))?;
                    let _ = std::fs::remove_file(installer_path);

                    std::process::Command::new(&target_appimage)
                        .spawn()
                        .map_err(|e| format!("Güncellenen AppImage başlatılamadı: {e}"))?;

                    return Ok(AppUpdateInstallResult {
                        mode: "auto_restart".to_string(),
                        file_path: target_appimage.display().to_string(),
                        message: "AppImage güncellendi. Uygulama yeni sürümle yeniden başlatılıyor.".to_string(),
                        will_exit: true,
                    });
                }
            }
        }

        std::process::Command::new("xdg-open")
            .arg(installer_path)
            .spawn()
            .map_err(|e| format!("Kurulum paketi açılamadı: {e}"))?;

        Ok(AppUpdateInstallResult {
            mode: "opened_package".to_string(),
            file_path: installer_path.display().to_string(),
            message: format!(
                "Güncelleme paketi indirildi ve açıldı: {}",
                installer_path.display()
            ),
            will_exit: false,
        })
    }

    #[cfg(not(any(target_os = "windows", target_os = "macos", target_os = "linux")))]
    {
        let _ = updates_dir;
        Ok(AppUpdateInstallResult {
            mode: "downloaded_only".to_string(),
            file_path: installer_path.display().to_string(),
            message: format!("Güncelleme paketi indirildi: {}", installer_path.display()),
            will_exit: false,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn asset(name: &str) -> GithubAsset {
        GithubAsset {
            name: name.to_string(),
            browser_download_url: format!(
                "https://github.com/ynsmrtpc/forgessh/releases/download/v0.2.0/{name}"
            ),
            size: 1024,
            digest: None,
        }
    }

    #[test]
    fn semver_comparison_works_across_variants() {
        assert!(is_newer_version("0.1.0", "0.1.1"));
        assert!(is_newer_version("0.1.0", "v0.2.0"));
        assert!(is_newer_version("0.9.9", "1.0.0"));
        assert!(is_newer_version("0.2.0-beta.1", "0.2.0"));

        assert!(!is_newer_version("0.1.0", "0.1.0"));
        assert!(!is_newer_version("0.2.0", "v0.1.9"));
        assert!(!is_newer_version("0.2.0", "0.2.0-rc.1"));
    }

    #[test]
    fn selects_best_asset_for_each_platform() {
        let assets = vec![
            asset("ForgeSSH_0.2.0_x64_en-US.msi"),
            asset("ForgeSSH_0.2.0_x64-setup.exe"),
            asset("ForgeSSH_0.2.0_universal.dmg"),
            asset("ForgeSSH_0.2.0_amd64.AppImage"),
            asset("ForgeSSH_0.2.0_amd64.deb"),
            asset("ForgeSSH_0.2.0_x64-setup.exe.sig"),
        ];

        assert_eq!(
            select_release_asset(&assets, "windows", "x86_64").map(|a| a.name.as_str()),
            Some("ForgeSSH_0.2.0_x64-setup.exe")
        );
        assert_eq!(
            select_release_asset(&assets, "macos", "aarch64").map(|a| a.name.as_str()),
            Some("ForgeSSH_0.2.0_universal.dmg")
        );
        assert_eq!(
            select_release_asset(&assets, "linux", "x86_64").map(|a| a.name.as_str()),
            Some("ForgeSSH_0.2.0_amd64.AppImage")
        );
    }

    #[test]
    fn validates_github_urls_and_rejects_untrusted_hosts() {
        assert!(validate_download_url(
            "https://github.com/ynsmrtpc/forgessh/releases/download/v0.2.0/ForgeSSH-setup.exe"
        )
        .is_ok());
        assert!(validate_download_url(
            "https://objects.githubusercontent.com/github-production-release-asset/foo.exe"
        )
        .is_ok());

        assert!(validate_download_url("http://github.com/foo.exe").is_err());
        assert!(validate_download_url("https://evil.example.com/foo.exe").is_err());
    }

    #[test]
    fn sanitizes_asset_filenames() {
        assert_eq!(
            sanitize_asset_filename("ForgeSSH_0.2.0_x64-setup.exe").unwrap(),
            "ForgeSSH_0.2.0_x64-setup.exe"
        );
        assert!(sanitize_asset_filename("../evil.exe").is_err());
        assert!(sanitize_asset_filename("dir/evil.exe").is_err());
        assert!(sanitize_asset_filename("").is_err());
    }

    #[test]
    fn parses_sha256_digest_and_validates_release_urls() {
        let valid = format!("sha256:{}", "ab".repeat(32));
        assert_eq!(parse_sha256_digest(&valid), Some("ab".repeat(32)));
        assert_eq!(parse_sha256_digest("sha512:deadbeef"), None);
        assert_eq!(parse_sha256_digest("sha256:xyz"), None);

        assert!(validate_release_page_url(
            "https://github.com/ynsmrtpc/forgessh/releases/tag/v0.2.0"
        )
        .is_ok());
        assert!(validate_release_page_url(
            "https://github.com/other/repo/releases/tag/v0.2.0"
        )
        .is_err());
        assert!(validate_release_page_url("http://github.com/ynsmrtpc/forgessh/releases").is_err());
        assert!(validate_release_page_url("https://evil.example.com/ynsmrtpc/forgessh").is_err());
    }
}
