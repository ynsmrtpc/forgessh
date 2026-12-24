/**
 * Rust tarafının Türkçe iletileri → İngilizce. {0}, {1}… iletideki değişen kısımlardır.
 * Rust tarafına yeni ileti eklenince buraya da eklenir; tests/i18n.test.ts eksikleri yakalar.
 */
export const EN_BACKEND: Record<string, string> = {
  // cron/mod.rs
  "Zamanlama ifadesi satır sonu içeremez.":
    "The schedule expression cannot contain line breaks.",
  "Zamanlama ifadesi boş olamaz.":
    "The schedule expression cannot be empty.",
  "Zamanlama ifadesi 5 alandan veya @daily/@reboot gibi bir takma addan oluşmalıdır (bulunan: {0}).":
    "The schedule expression must have 5 fields or be an alias such as @daily or @reboot (found: {0}).",
  "Komut satır sonu içeremez.":
    "The command cannot contain line breaks.",
  "Komut boş olamaz.":
    "The command cannot be empty.",
  "Crontab yazılamadı: {0}":
    "Could not write the crontab: {0}",
  "Yorum satır sonu içeremez.":
    "The comment cannot contain line breaks.",
  "Geçersiz crontab satır indeksi: {0}":
    "Invalid crontab line index: {0}",

  // discovery/scanner.rs
  "Bilinmeyen Linux":
    "Unknown Linux",

  // docker/mod.rs
  "Docker Engine Termux/Android ortamında desteklenmez (Linux çekirdek namespace/cgroup desteği gerektirir).":
    "Docker Engine is not supported on Termux/Android (it needs Linux kernel namespaces/cgroups).",
  "Konteyner ID veya adı boş olamaz":
    "Container ID or name cannot be empty",
  "Konteyner referansı '-' ile başlayamaz":
    "A container reference cannot start with '-'",
  "Konteyner referansı çok uzun":
    "The container reference is too long",
  "Geçersiz konteyner ID veya adı: yalnızca [a-zA-Z0-9_.-] karakterlerine izin verilir":
    "Invalid container ID or name: only [a-zA-Z0-9_.-] characters are allowed",
  "{0} (çıkış kodu: {1})":
    "{0} (exit code: {1})",
  "Docker konteyner listesi alınamadı":
    "Could not list Docker containers",
  "Docker imaj listesi alınamadı":
    "Could not list Docker images",
  "Desteklenmeyen konteyner işlemi: {0}":
    "Unsupported container action: {0}",
  "Docker işlemi başarısız":
    "The Docker operation failed",
  "Konteyner logları alınamadı":
    "Could not read the container logs",
  "Geçersiz yeniden başlatma politikası: {0}":
    "Invalid restart policy: {0}",
  "İmaj adı boş olamaz":
    "Image name cannot be empty",
  "İmaj adı boşluk veya kontrol karakteri içeremez":
    "Image name cannot contain spaces or control characters",
  "Ek argümanlarda izin verilmeyen kabuk karakteri tespit edildi":
    "A disallowed shell character was found in the extra arguments",
  "Konteyner başlatılamadı":
    "Could not start the container",

  // doctor/mod.rs
  "Uyarı: Önerilen komut otomatik olarak çalıştırılmaz; çalıştırmadan önce içeriğini doğrulamanız ve manuel onay vermeniz gerekir.":
    "Warning: The suggested command is never run automatically; verify its content and approve it manually before running it.",
  "Port çakışması tespit edildi ({0}).":
    "Port conflict detected ({0}).",
  "Hedef TCP/UDP portu başka bir aktif servis veya süreç tarafından dinleniyor.":
    "Another active service or process is listening on the target TCP/UDP port.",
  "APT/DPKG paket yöneticisi kilidi çakışması ({0}).":
    "APT/DPKG package manager lock conflict ({0}).",
  "Başka bir apt/dpkg veya unattended-upgrades süreci paket veritabanını kilitli tutuyor.":
    "Another apt/dpkg or unattended-upgrades process is holding the package database lock.",
  "Yetki yetersizliği hatası ({0}).":
    "Insufficient privileges ({0}).",
  "Komut veya dosya erişimi yönetici (sudo/root) izni ya da uygun dosya sahipliği gerektiriyor.":
    "The command or file access requires administrator (sudo/root) rights or the right file ownership.",
  "Bellek yetersizliği / OOM durumu ({0}).":
    "Out of memory / OOM condition ({0}).",
  "Sunucuda kullanılabilir RAM ve swap alanı tükendiği için çekirdek süreci sonlandırdı.":
    "The kernel terminated the process because the server ran out of RAM and swap.",
  "DNS ad çözümleme hatası ({0}).":
    "DNS resolution error ({0}).",
  "Sunucu alan adlarını IP adresine çözümleyemiyor; /etc/resolv.conf veya systemd-resolved ayarları sorunlu olabilir.":
    "The server cannot resolve domain names to IP addresses; /etc/resolv.conf or the systemd-resolved settings may be faulty.",
  "Genel kurulum veya servis hatası ({0}).":
    "General installation or service error ({0}).",
  "Son 50 log satırında bilinen standart kalıplarla eşleşmeyen bir çıkış hatası görüldü; servis günlüğü incelenmelidir.":
    "The last 50 log lines contain an exit error that matches no known pattern; review the service log.",
  "HTTP istemcisi başlatılamadı: {0}":
    "Could not start the HTTP client: {0}",
  "LLM isteği başarısız: {0}":
    "LLM request failed: {0}",
  "LLM API hata kodu döndü: {0}":
    "The LLM API returned an error code: {0}",
  "LLM yanıtı JSON olarak okunamadı: {0}":
    "Could not read the LLM response as JSON: {0}",
  "LLM yanıtında içerik bulunamadı":
    "The LLM response has no content",
  "Ollama isteği başarısız: {0}":
    "Ollama request failed: {0}",
  "Ollama API hata kodu döndü: {0}":
    "The Ollama API returned an error code: {0}",
  "Ollama yanıtı JSON olarak okunamadı: {0}":
    "Could not read the Ollama response as JSON: {0}",
  "Ollama yanıtında message.content bulunamadı":
    "message.content is missing from the Ollama response",
  "LLM yanıtında choices[0].message.content bulunamadı":
    "choices[0].message.content is missing from the LLM response",
  "Desteklenmeyen AI sağlayıcısı: {0}":
    "Unsupported AI provider: {0}",
  "LLM JSON çıktısı ayrıştırılamadı: {0}":
    "Could not parse the LLM's JSON output: {0}",

  // files/mod.rs
  "Uzak yol boş olamaz":
    "Remote path cannot be empty",
  "Uzak yol geçersiz kontrol karakteri içeriyor":
    "Remote path contains an invalid control character",
  "Uzak yol '/' ile başlamalıdır":
    "Remote path must start with '/'",
  "Kritik sistem kök yolu silinemez: '{0}'":
    "A critical system root path cannot be deleted: '{0}'",
  "Uzak dosya komutu başarısız (çıkış kodu: {0})":
    "Remote file command failed (exit code: {0})",
  "Dosya boyutu okunamadı: '{0}'":
    "Could not read the file size: '{0}'",
  "Dosya 512 KB sınırını aşıyor ({0} bayt)":
    "The file exceeds the 512 KB limit ({0} bytes)",
  "Base64 çözümleme hatası: {0}":
    "Base64 decoding error: {0}",
  "{0} kaydedildi (.forgessh.bak yedeği etkin)":
    "{0} saved (.forgessh.bak backup on)",

  // hardening/mod.rs
  "İlk Gün Zırhlama (PermitRootLogin, UFW, Fail2ban, unattended-upgrades, systemd) Termux/Android sunucularda desteklenmez. Termux için 'Kasa & Cihaz' kontrol listesini kullanın.":
    "First-Day Hardening (PermitRootLogin, UFW, Fail2ban, unattended-upgrades, systemd) is not supported on Termux/Android servers. Use the 'Vault & Device' checklist for Termux.",
  "Bu sunucuya parolayla bağlanıyorsunuz; parola girişi kapatılırsa ForgeSSH bir daha bağlanamaz. Önce sunucu kaydını SSH anahtarı kullanacak şekilde düzenleyin.":
    "You connect to this server with a password; if password login is disabled, ForgeSSH will no longer be able to connect. First edit the server entry to use an SSH key.",
  "Bu sunucuya root parolasıyla bağlanıyorsunuz; root girişi kısıtlanırsa ForgeSSH bir daha bağlanamaz. Önce sunucu kaydını SSH anahtarı kullanacak şekilde düzenleyin.":
    "You connect to this server with the root password; if root login is restricted, ForgeSSH will no longer be able to connect. First edit the server entry to use an SSH key.",
  "Özel SSH portu 1 ile 65535 arasında olmalıdır.":
    "The custom SSH port must be between 1 and 65535.",

  // lib.rs
  "Kasa kilidi hatası: {0}":
    "Vault lock error: {0}",
  "Envanter kilidi hatası: {0}":
    "Inventory lock error: {0}",
  "Yeni ayarlarla giriş deneniyor (port {0})":
    "Trying to log in with the new settings (port {0})",
  "Yeni ayarlarla giriş doğrulandı, ayarlar kalıcı":
    "Login with the new settings verified; the settings are now permanent",
  "Yeni ayarlar onaylanamadı (geri alma süresi dolmuş olabilir)":
    "The new settings could not be confirmed (the rollback window may have expired)",
  "{0}. SSH ve güvenlik duvarı ayarları eski haline döndürüldü.":
    "{0}. The SSH and firewall settings were restored.",
  "{0}. Eski ayarlar hemen geri yüklenemedi; koruma kurulduysa sunucu en geç 5 dakika içinde kendiliğinden geri dönecek.":
    "{0}. The old settings could not be restored right away; if the safeguard was set up, the server will roll back on its own within 5 minutes.",
  "Port {0} üzerinden yeni oturum açılamadı ({1}). Sağlayıcınızın güvenlik duvarı bu portu engelliyor olabilir":
    "Could not open a new session on port {0} ({1}). Your provider's firewall may be blocking this port",
  "Sunucuda sudo kurulu değil. Terminalde root olarak 'apt-get install sudo' çalıştırıp yeniden deneyin.":
    "sudo is not installed on the server. Run 'apt-get install sudo' as root in the terminal and try again.",
  "Bu kullanıcı sudo için parola istiyor veya sudo yetkisi yok ({0}). Kasa sayfasından sunucuyu düzenleyip sudo parolasını girin.":
    "This user needs a password for sudo or has no sudo rights ({0}). Edit the server on the Vault page and enter the sudo password.",
  "Başka bir kurulum kuyruğu zaten çalışıyor.":
    "Another install queue is already running.",
  "Termux sunucuda çalıştırılamayan paketler: {0}":
    "Packages that cannot run on a Termux server: {0}",
  "Zırhlama planı için önce bir sunucu seçin.":
    "Select a server first for the hardening plan.",
  "aaPanel API anahtarı boş olamaz.":
    "The aaPanel API key cannot be empty.",
  "API anahtarı şifreli kasaya kaydedildi, ancak panel doğrulanamadı: {0}":
    "The API key was saved to the encrypted vault, but the panel could not be verified: {0}",
  "API anahtarı şifreli kasaya kaydedildi, ancak SSH bağlantısı kurulamadı: {0}":
    "The API key was saved to the encrypted vault, but the SSH connection failed: {0}",

  // planner/mod.rs
  "{0} (Termux/Android supported_os tanımı yok)":
    "{0} (no Termux/Android entry in supported_os)",
  "2 GB Swap Alanı Oluştur":
    "Create 2 GB of Swap",
  "Adım {0}/{1} başlatılıyor: {2}":
    "Starting step {0}/{1}: {2}",
  "SSH yürütme hatası: {0}":
    "SSH execution error: {0}",
  "Komut tamamlandı (çıkış kodu: 0)":
    "Command completed (exit code: 0)",
  "Komut başarısız (çıkış kodu: {0})":
    "Command failed (exit code: {0})",
  "'{0}' adımı başarısız oldu (exit_code={1}): {2}":
    "Step '{0}' failed (exit_code={1}): {2}",
  "Kurulum doğrulandı":
    "Installation verified",
  "Kurulum komutları tamamlandı ancak doğrulama başarısız (çıkış kodu: {0}). Servisin durumunu kontrol edin.":
    "The installation commands completed, but verification failed (exit code: {0}). Check the service status.",

  // recipes/mod.rs
  "Reçete dizini okunamadı ({0}): {1}":
    "Could not read the recipe directory ({0}): {1}",
  "Reçete dizin girdisi okunamadı: {0}":
    "Could not read a recipe directory entry: {0}",
  "Reçete dosyası okunamadı ({0}): {1}":
    "Could not read the recipe file ({0}): {1}",
  "Reçete YAML ayrıştırma hatası ({0}): {1}":
    "Recipe YAML parse error ({0}): {1}",

  // ssh/pty.rs
  "PTY oturumu bulunamadı: {0}":
    "PTY session not found: {0}",
  "PTY oturumu kapalı: {0}":
    "PTY session is closed: {0}",
  "PTY kanalı açılamadı: {0}":
    "Could not open the PTY channel: {0}",
  "PTY isteği başarısız: {0}":
    "PTY request failed: {0}",
  "Kabuk başlatılamadı: {0}":
    "Could not start the shell: {0}",

  // ssh/russh_client.rs
  "SSH sunucu anahtar parmak izi uyuşmuyor (olası MITM saldırısı veya sunucu yeniden kurulumu). Beklenen: {0}, Gözlenen: {1}. Bağlantı güvenlik nedeniyle reddedildi.":
    "The SSH server key fingerprint does not match (possible MITM attack or server reinstall). Expected: {0}, Observed: {1}. The connection was refused for security reasons.",
  "Sudo kullanılamadı ({0}). Parola yanlışsa Kasa sayfasından güncelleyin; kullanıcının sudo yetkisi yoksa yetkili bir kullanıcıyla bağlanın.":
    "Could not use sudo ({0}). If the password is wrong, update it on the Vault page; if the user has no sudo rights, connect with a user that does.",
  "Aktif SSH oturumu yok":
    "No active SSH session",
  "Tünel hedef adresi boş olamaz.":
    "The tunnel target address cannot be empty.",
  "Tünel hedef portu geçersiz (0).":
    "Invalid tunnel target port (0).",
  "Yerel loopback tünel portu açılamadı: {0}":
    "Could not open the local loopback tunnel port: {0}",
  "Yerel tünel adresi okunamadı: {0}":
    "Could not read the local tunnel address: {0}",
  "{0} — macOS Yerel Ağ izni engelliyor olabilir: Sistem Ayarları → Gizlilik ve Güvenlik → Yerel Ağ bölümünde ForgeSSH'yi kapatıp açın ve uygulamayı yeniden başlatın.":
    "{0} — macOS Local Network permission may be blocking this: toggle ForgeSSH off and on under System Settings → Privacy & Security → Local Network, then restart the app.",
  "Anahtar algoritması hazırlanamadı: {0}":
    "Could not prepare the key algorithm: {0}",
  "Özel anahtar yüklenemedi: {0}":
    "Could not load the private key: {0}",
  "Parola veya özel anahtar belirtilmedi":
    "No password or private key was provided",
  "Kimlik doğrulama sunucu tarafından reddedildi":
    "The server rejected the authentication",

  // ssh/transport.rs
  "SSH bağlantısı kurulamadı: {0}":
    "Could not establish the SSH connection: {0}",
  "Kimlik doğrulama başarısız: {0}":
    "Authentication failed: {0}",
  "Komut yürütme hatası: {0}":
    "Command execution error: {0}",
  "Bağlantı zaman aşımına uğradı":
    "The connection timed out",
  "Kurulum durduruldu":
    "Installation stopped",

  // systemd/mod.rs
  "Systemd servis yönetimi Termux/Android sunucularda desteklenmez. Termux Servisler (runit / sv) ekranını kullanın.":
    "Systemd service management is not supported on Termux/Android servers. Use the Termux Services (runit / sv) page.",
  "Geçersiz systemd birim adı: '{0}'":
    "Invalid systemd unit name: '{0}'",
  "systemctl list-units çıkış kodu: {0}":
    "systemctl list-units exit code: {0}",
  "Komut başarısız oldu (çıkış kodu: {0})":
    "The command failed (exit code: {0})",
  "Geçersiz systemd aksiyonu: '{0}'":
    "Invalid systemd action: '{0}'",
  "{0} için '{1}' işlemi tamamlandı.":
    "'{1}' completed for {0}.",
  "{0} için '{1}' işlemi (sudo) tamamlandı.":
    "'{1}' (sudo) completed for {0}.",

  // termux/mod.rs
  "Geçersiz Termux servis adı uzunluğu: '{0}'":
    "Invalid Termux service name length: '{0}'",
  "Geçersiz Termux servis adı: '{0}'":
    "Invalid Termux service name: '{0}'",
  "Geçersiz Termux servis adı: '{0}' (yalnızca A-Z, a-z, 0-9, '.', '_', '-')":
    "Invalid Termux service name: '{0}' (only A-Z, a-z, 0-9, '.', '_', '-')",
  "Termux durum yoklaması zaman aşımına uğradı.":
    "The Termux status check timed out.",
  "Termux durum yoklaması başarısız (çıkış kodu: {0}).":
    "The Termux status check failed (exit code: {0}).",
  "Pil/Wi-Fi verisi termux-panel önbelleğinden anlık okundu.":
    "Battery/Wi-Fi data was read from the termux-panel cache.",
  "termux-battery-status yanıt vermedi (MIUI/Android pil kısıtlaması veya Termux:API uygulaması eksik olabilir).":
    "termux-battery-status did not respond (MIUI/Android battery restrictions may apply or the Termux:API app may be missing).",
  "termux-wifi-connectioninfo yanıt vermedi (Konum izni veya Termux:API kontrol edilmeli).":
    "termux-wifi-connectioninfo did not respond (check the location permission or Termux:API).",
  "Pil ve Wi-Fi verisi için `pkg install termux-api` ve Termux:API uygulaması gereklidir.":
    "Battery and Wi-Fi data require `pkg install termux-api` and the Termux:API app.",
  "{0} komutu zaman aşımına uğradı.":
    "The {0} command timed out.",
  "{0} bulunamadı. Termux üzerinde `termux-tools` paketinin kurulu olduğundan emin olun.":
    "{0} was not found. Make sure the `termux-tools` package is installed on Termux.",
  "Wake-lock etkinleştirildi (termux-wake-lock).":
    "Wake-lock enabled (termux-wake-lock).",
  "Wake-lock kaldırıldı (termux-wake-unlock).":
    "Wake-lock released (termux-wake-unlock).",
  "{0} başarısız oldu (çıkış kodu: {1}).":
    "{0} failed (exit code: {1}).",
  "Termux servis listesi alınamadı (çıkış kodu: {0})":
    "Could not list Termux services (exit code: {0})",
  "Geçersiz Termux servis aksiyonu: '{0}'":
    "Invalid Termux service action: '{0}'",
  "'{0}' için '{1}' işlemi zaman aşımına uğradı.":
    "'{1}' timed out for '{0}'.",
  "{0} için '{1}' başarısız (çıkış kodu: {2}).":
    "'{1}' failed for {0} (exit code: {2}).",
  "'{0}' log okuması zaman aşımına uğradı.":
    "Reading the '{0}' log timed out.",
  "Log dosyası bulunamadı: {0}":
    "Log file not found: {0}",

  // updater/mod.rs
  "Çok fazla yönlendirme (maksimum 10).":
    "Too many redirects (maximum 10).",
  "Geçersiz güncelleme indirme adresi: {0}":
    "Invalid update download URL: {0}",
  "Güvenlik nedeniyle yalnızca HTTPS indirme adreslerine izin verilir.":
    "For security, only HTTPS download URLs are allowed.",
  "İndirme adresinde geçerli alan adı bulunamadı.":
    "The download URL has no valid domain name.",
  "Güvenilmeyen güncelleme kaynağı ({0}): yalnızca github.com adreslerine izin verilir.":
    "Untrusted update source ({0}): only github.com URLs are allowed.",
  "Geçersiz sürüm sayfası adresi: {0}":
    "Invalid release page URL: {0}",
  "Yalnızca HTTPS adresleri açılabilir.":
    "Only HTTPS URLs can be opened.",
  "Yalnızca github.com sürüm sayfaları açılabilir ({0}).":
    "Only github.com release pages can be opened ({0}).",
  "Sürüm adresi resmi ForgeSSH deposuna ait değil.":
    "The release URL does not belong to the official ForgeSSH repository.",
  "Tarayıcı açılamadı: {0}":
    "Could not open the browser: {0}",
  "Bu platformda tarayıcı otomatik açılamıyor.":
    "The browser cannot be opened automatically on this platform.",
  "Güncelleme dosya adı boş olamaz.":
    "The update file name cannot be empty.",
  "Geçersiz güncelleme dosya adı: {0}":
    "Invalid update file name: {0}",
  "GitHub Releases bağlantısı başarısız: {0}":
    "Could not connect to GitHub Releases: {0}",
  "Yayınlanmış sürüm bulunamadı":
    "No published release found",
  "GitHub API istek sınırı aşıldı. Lütfen birkaç dakika sonra tekrar deneyin.":
    "GitHub API rate limit exceeded. Try again in a few minutes.",
  "GitHub Releases yanıt hatası (HTTP {0}).":
    "GitHub Releases response error (HTTP {0}).",
  "GitHub sürüm yanıtı ayrıştırılamadı: {0}":
    "Could not parse the GitHub release response: {0}",
  "Geçici güncelleme dizini oluşturulamadı: {0}":
    "Could not create the temporary update directory: {0}",
  "İndirme istemcisi başlatılamadı: {0}":
    "Could not start the download client: {0}",
  "Güncelleme paketi indirilemedi: {0}":
    "Could not download the update package: {0}",
  "Güncelleme dosyası sunucudan alınamadı (HTTP {0}).":
    "Could not get the update file from the server (HTTP {0}).",
  "Geçici kurulum dosyası oluşturulamadı: {0}":
    "Could not create the temporary installer file: {0}",
  "İndirme akışı kesildi: {0}":
    "The download was interrupted: {0}",
  "İndirilen paket diske yazılamadı: {0}":
    "Could not write the downloaded package to disk: {0}",
  "İndirilen dosya tamamlanamadı: {0}":
    "Could not finalize the downloaded file: {0}",
  "SHA-256 doğrulaması başarısız (beklenen: {0}, alınan: {1}). Güncelleme dosyası güvenlik nedeniyle silindi.":
    "SHA-256 verification failed (expected: {0}, got: {1}). The update file was deleted for security reasons.",
  "İndirilen dosya taşınamadı: {0}":
    "Could not move the downloaded file: {0}",
  "{0} kurulumu başlatılıyor...":
    "Starting the {0} installation...",
  "Mevcut uygulama yolu okunamadı: {0}":
    "Could not read the current app path: {0}",
  "Güncelleme betiği yazılamadı: {0}":
    "Could not write the update script: {0}",
  "Güncelleme yükleyicisi başlatılamadı: {0}":
    "Could not start the update installer: {0}",
  "Güncelleme indirildi. Uygulama kapanıyor, yeni sürüm kurulup otomatik yeniden başlatılacak.":
    "The update was downloaded. The app is closing; the new version will be installed and restarted automatically.",
  "Güncelleme paketi açılamadı: {0}":
    "Could not open the update package: {0}",
  "Disk kalıbı (.dmg) açıldı. ForgeSSH simgesini Applications klasörüne sürükleyerek güncellemeyi tamamlayın.":
    "The disk image (.dmg) was opened. Drag the ForgeSSH icon to the Applications folder to finish the update.",
  "AppImage kopyalanamadı: {0}":
    "Could not copy the AppImage: {0}",
  "AppImage çalıştırma izni ayarlanamadı: {0}":
    "Could not make the AppImage executable: {0}",
  "AppImage güncellenemedi: {0}":
    "Could not update the AppImage: {0}",
  "Güncellenen AppImage başlatılamadı: {0}":
    "Could not start the updated AppImage: {0}",
  "AppImage güncellendi. Uygulama yeni sürümle yeniden başlatılıyor.":
    "The AppImage was updated. The app is restarting with the new version.",
  "Kurulum paketi açılamadı: {0}":
    "Could not open the installer package: {0}",
  "Güncelleme paketi indirildi ve açıldı: {0}":
    "The update package was downloaded and opened: {0}",
  "Güncelleme paketi indirildi: {0}":
    "The update package was downloaded: {0}",

  // updates/mod.rs
  "Paket listesi yenilenemedi: {0}":
    "Could not refresh the package list: {0}",
  "Güncelleme durumu okunamadı: {0}":
    "Could not read the update status: {0}",

  // vault/key_store.rs
  "Anahtarlık kullanılamıyor":
    "The keychain is unavailable",

  // vault/store.rs
  "Kasa dizini oluşturulamadı: {0}":
    "Could not create the vault directory: {0}",
  "Anahtarlıktaki kasa anahtarı bozuk.":
    "The vault key in the keychain is corrupted.",
  "Kasa anahtarı bu cihazda bulunamadı. Kasa başka bir bilgisayardan kopyalanmış olabilir.":
    "The vault key was not found on this device. The vault may have been copied from another computer.",
  "Kasa anahtarı işletim sistemi anahtarlığından okunamadı: {0}":
    "Could not read the vault key from the operating system keychain: {0}",
  "Sunucu adı boş olamaz.":
    "Server name cannot be empty.",
  "Sunucu adresi (host) boş olamaz.":
    "Server address (host) cannot be empty.",
  "SSH kullanıcı adı boş olamaz.":
    "SSH user name cannot be empty.",
  "Geçersiz SSH port numarası (0).":
    "Invalid SSH port number (0).",
  "Güncellenecek sunucu bulunamadı: {0}":
    "The server to update was not found: {0}",
  "Keşif bekleniyor":
    "Awaiting discovery",
  "Silinecek sunucu bulunamadı: {0}":
    "The server to delete was not found: {0}",
  "Sunucu bulunamadı: {0}":
    "Server not found: {0}",
  "Kayıtlı SSH parmak izi farklı olduğu için üzerine yazılamadı. Beklenen: {0}, Gözlenen: {1}.":
    "The saved SSH fingerprint is different, so it was not overwritten. Expected: {0}, Observed: {1}.",
  "Geçersiz SSH parmak izi (SHA256:... bekleniyor).":
    "Invalid SSH fingerprint (expected SHA256:...).",
  "Geçersiz aaPanel port numarası (0).":
    "Invalid aaPanel port number (0).",
  "Yerel kasa disk üzerinden yüklenemediği için kalıcı yazma devre dışı.":
    "Saving is disabled because the local vault could not be loaded from disk.",
  "Kasa verisi serileştirilemedi: {0}":
    "Could not serialize the vault data: {0}",
  "AES-256-GCM başlatılamadı: {0}":
    "Could not initialize AES-256-GCM: {0}",
  "Kasa şifreleme işlemi başarısız oldu.":
    "Vault encryption failed.",
  "Şifreli zarf oluşturulamadı: {0}":
    "Could not create the encrypted envelope: {0}",
  "Şifreli kasa dosyası güncellenemedi: {0}":
    "Could not update the encrypted vault file: {0}",
  "Cihaz anahtarı okunamadı: {0}":
    "Could not read the device key: {0}",
  "Geçersiz cihaz anahtarı uzunluğu: {0} bayt (beklenen {1} bayt)":
    "Invalid device key length: {0} bytes (expected {1} bytes)",
  "Şifreli kasa dosyası okunamadı: {0}":
    "Could not read the encrypted vault file: {0}",
  "Şifreli kasa zarfı ayrıştırılamadı: {0}":
    "Could not parse the encrypted vault envelope: {0}",
  "Desteklenmeyen kasa sürümü: {0}":
    "Unsupported vault version: {0}",
  "Cihaz anahtarı kasa dosyasıyla eşleşmiyor.":
    "The device key does not match the vault file.",
  "Geçersiz nonce kodlaması: {0}":
    "Invalid nonce encoding: {0}",
  "Geçersiz AES-GCM nonce uzunluğu.":
    "Invalid AES-GCM nonce length.",
  "Geçersiz şifreli veri kodlaması: {0}":
    "Invalid ciphertext encoding: {0}",
  "Kasa şifresi çözülemedi (bütünlük doğrulaması başarısız).":
    "Could not decrypt the vault (integrity check failed).",
  "Çözülen kasa JSON verisi okunamadı: {0}":
    "Could not read the decrypted vault JSON: {0}",
  "Kısıtlı dosya oluşturulamadı ({0}): {1}":
    "Could not create the restricted file ({0}): {1}",
  "Kısıtlı dosyaya yazılamadı ({0}): {1}":
    "Could not write to the restricted file ({0}): {1}",
  "Dosyaya yazılamadı ({0}): {1}":
    "Could not write to the file ({0}): {1}",
  "Dosya açılamadı ({0}): {1}":
    "Could not open the file ({0}): {1}",
  "Dosya izinleri 0600 yapılamadı ({0}): {1}":
    "Could not set the file permissions to 0600 ({0}): {1}",

  // webstack/aapanel.rs
  "aaPanel API IP beyaz listesi bu isteği reddetti. aaPanel Ayarlar > API bölümünden `127.0.0.1` adresini izin verilen IP listesine (`limit_addr`) ekleyin.":
    "The aaPanel API IP allowlist rejected this request. In aaPanel Settings > API, add `127.0.0.1` to the allowed IP list (`limit_addr`).",
  "aaPanel Open API doğrulaması başarısız oldu. API'nin açık olduğundan ve API anahtarının doğru kaydedildiğinden emin olun.":
    "aaPanel Open API verification failed. Make sure the API is enabled and the API key was saved correctly.",
  "aaPanel API hatası: {0}":
    "aaPanel API error: {0}",
  "aaPanel salt-okunur keşif zaman aşımına uğradı.":
    "aaPanel read-only discovery timed out.",
  "Giriş yolu (Security Entrance) aktif. Salt-okunur SSH görünümü çalışır; yazma işlemleri için API anahtarı ekleyin.":
    "The security entrance is active. The read-only SSH view works; add an API key for write operations.",
  "aaPanel Open API kapalı görünüyor. Yazma işlemleri için aaPanel Ayarlar > API bölümünden etkinleştirin ve `127.0.0.1` adresini beyaz listeye ekleyin.":
    "The aaPanel Open API appears to be off. For write operations, enable it in aaPanel Settings > API and add `127.0.0.1` to the allowlist.",
  "Bu işlem için aaPanel API anahtarı gereklidir. Web Yığını ekranındaki aaPanel API bağlantısı formundan anahtarınızı yerel şifreli kasaya ekleyin.":
    "This operation requires an aaPanel API key. Add your key to the local encrypted vault with the aaPanel API form on the web stack page.",
  "[mock aaPanel API] {0} işlemi başarılı.":
    "[mock aaPanel API] {0} succeeded.",
  "aaPanel tünel HTTP istemcisi başlatılamadı: {0}":
    "Could not start the aaPanel tunnel HTTP client: {0}",
  "SSH tüneli üzerinden aaPanel API'ye ulaşılamadı ({0}://127.0.0.1:{1}): {2}. Port ve TLS (HTTPS) ayarını kontrol edin.":
    "Could not reach the aaPanel API through the SSH tunnel ({0}://127.0.0.1:{1}): {2}. Check the port and TLS (HTTPS) settings.",
  "aaPanel yönlendirme yanıtı verdi (HTTP {0}). TLS (HTTPS) veya port ayarını kontrol edin.":
    "aaPanel returned a redirect (HTTP {0}). Check the TLS (HTTPS) or port setting.",
  "aaPanel API beklenmeyen HTTP durum kodu döndürdü: {0}.":
    "The aaPanel API returned an unexpected HTTP status code: {0}.",
  "İşlem reddedildi":
    "The operation was rejected",
  "aaPanel üzerinden ters vekil (Proxy) sitesi oluşturma şu an desteklenmiyor; PHP veya Statik site oluşturabilir ya da ters vekil kuralını doğrudan aaPanel arayüzünden tanımlayabilirsiniz.":
    "Creating a reverse proxy site through aaPanel is not supported yet; create a PHP or static site, or define the reverse proxy rule directly in aaPanel.",
  "aaPanel sitesi oluşturuldu.":
    "aaPanel site created.",
  "aaPanel sitesi bulunamadı: '{0}'":
    "aaPanel site not found: '{0}'",
  "Site etkinleştirildi.":
    "Site enabled.",
  "Site durduruldu.":
    "Site stopped.",
  "aaPanel vhost yapılandırması okunurken zaman aşımı.":
    "Reading the aaPanel vhost configuration timed out.",
  "Site yapılandırma dosyası bulunamadı.":
    "Site configuration file not found.",
  "aaPanel veritabanı oluşturuldu.":
    "aaPanel database created.",
  "aaPanel veritabanı kaydı bulunamadı: '{0}'":
    "aaPanel database record not found: '{0}'",
  "aaPanel veritabanı silindi.":
    "aaPanel database deleted.",
  "aaPanel veritabanı yedeği alındı.":
    "aaPanel database backed up.",
  "aaPanel SSL yenileme isteği gönderildi.":
    "aaPanel SSL renewal request sent.",
  "aaPanel FTP hesabı oluşturuldu.":
    "aaPanel FTP account created.",
  "aaPanel FTP hesabı bulunamadı: '{0}'":
    "aaPanel FTP account not found: '{0}'",
  "aaPanel FTP hesabı silindi.":
    "aaPanel FTP account deleted.",
  "aaPanel yazma işlemleri doğrudan açık port yerine SSH `direct-tcpip` tüneli (`127.0.0.1`) üzerinden imzalı API ile çalışır.":
    "aaPanel write operations use the signed API through an SSH `direct-tcpip` tunnel (`127.0.0.1`) instead of an open port.",
  "Salt-okunur SSH modu aktif. Site, veritabanı, SSL ve FTP değişiklikleri için aaPanel API anahtarını yerel kasaya ekleyin.":
    "Read-only SSH mode is active. To change sites, databases, SSL and FTP, add an aaPanel API key to the local vault.",
  "Güvenlik gereği aaPanel Dosya Yöneticisi API'si devre dışıdır; dosya düzenleme için ForgeSSH Dosya Yöneticisi ekranını kullanın.":
    "For security, the aaPanel File Manager API is disabled; use the ForgeSSH file manager page to edit files.",

  // webstack/mod.rs
  "Geçersiz site adı uzunluğu: '{0}'":
    "Invalid site name length: '{0}'",
  "Geçersiz site adı: '{0}'":
    "Invalid site name: '{0}'",
  "Geçersiz site adı: '{0}' (yalnızca A-Z, a-z, 0-9, '.', '_', '-')":
    "Invalid site name: '{0}' (only A-Z, a-z, 0-9, '.', '_', '-')",
  "Geçersiz alan adı uzunluğu: '{0}'":
    "Invalid domain name length: '{0}'",
  "Geçersiz alan adı: '{0}'":
    "Invalid domain name: '{0}'",
  "Geçersiz alan adı etiketi: '{0}'":
    "Invalid domain label: '{0}'",
  "Alan adı etiketi '-' ile başlayıp bitemez: '{0}'":
    "A domain label cannot start or end with '-': '{0}'",
  "Geçersiz karakter içeren alan adı: '{0}'":
    "The domain name contains an invalid character: '{0}'",
  "Veritabanı/kullanıcı adı boş olamaz.":
    "Database/user name cannot be empty.",
  "Veritabanı/kullanıcı adı çok uzun: '{0}'":
    "Database/user name is too long: '{0}'",
  "Geçersiz veritabanı/kullanıcı adı: '{0}' (harf veya '_' ile başlamalı)":
    "Invalid database/user name: '{0}' (must start with a letter or '_')",
  "Geçersiz veritabanı/kullanıcı adı: '{0}' (yalnızca A-Z, a-z, 0-9, '_')":
    "Invalid database/user name: '{0}' (only A-Z, a-z, 0-9, '_')",
  "Sistem veritabanı silinemez: '{0}'":
    "A system database cannot be deleted: '{0}'",
  "Geçersiz FTP kullanıcı adı uzunluğu: '{0}'":
    "Invalid FTP user name length: '{0}'",
  "Geçersiz FTP kullanıcı adı: '{0}'":
    "Invalid FTP user name: '{0}'",
  "Geçersiz FTP kullanıcı adı: '{0}' (yalnızca A-Z, a-z, 0-9, '.', '_', '-')":
    "Invalid FTP user name: '{0}' (only A-Z, a-z, 0-9, '.', '_', '-')",
  "Geçersiz PM2 uygulama adı: '{0}'":
    "Invalid PM2 app name: '{0}'",
  "Geçersiz PM2 aksiyonu: '{0}' (izin verilenler: start, stop, restart, delete)":
    "Invalid PM2 action: '{0}' (allowed: start, stop, restart, delete)",
  "Termux ortamında 1024 altındaki ayrıcalıklı portlar kullanılamaz: {0}":
    "Privileged ports below 1024 cannot be used on Termux: {0}",
  "Port {0} Termux sistem servisleri için ayrılmıştır (ayrılmış portlar: 8022, 8080, 8090, 7681).":
    "Port {0} is reserved for Termux system services (reserved ports: 8022, 8080, 8090, 7681).",
  "Port numarası 1 ile 65535 arasında olmalıdır.":
    "The port number must be between 1 and 65535.",
  "Proxy hedefi 'http://' veya 'https://' ile başlamalıdır.":
    "The proxy target must start with 'http://' or 'https://'.",
  "Proxy hedef adresi çok uzun.":
    "The proxy target address is too long.",
  "Proxy hedefi geçersiz karakter içeriyor: '{0}'":
    "The proxy target contains an invalid character: '{0}'",
  "Proxy hedefinde sunucu adresi eksik.":
    "The proxy target has no host address.",
  "Geçersiz PHP sürümü: '{0}'":
    "Invalid PHP version: '{0}'",
  "Site kök dizini '/' ile başlamalıdır: '{0}'":
    "The site root directory must start with '/': '{0}'",
  "Site kök dizini geçersiz karakter içeriyor: '{0}'":
    "The site root directory contains an invalid character: '{0}'",
  "Site kök dizininde '..' kullanılamaz: '{0}'":
    "The site root directory cannot contain '..': '{0}'",
  "Korunan sistem dizini site kökü olarak kullanılamaz: '{0}'":
    "A protected system directory cannot be used as the site root: '{0}'",
  "Veritabanı parolası 8 ile 128 karakter arasında olmalıdır.":
    "The database password must be 8 to 128 characters long.",
  "Veritabanı parolası tırnak, ters eğik çizgi veya kontrol karakteri içeremez.":
    "The database password cannot contain quotes, backslashes or control characters.",
  "PM2 listeleme zaman aşımına uğradı.":
    "Listing PM2 processes timed out.",
  "PM2 '{0}' işlemi zaman aşımına uğradı.":
    "PM2 '{0}' timed out.",
  "PM2 '{0}' için '{1}' işlemi tamamlandı.":
    "'{1}' completed for PM2 '{0}'.",
  "PM2 '{0}' için '{1}' başarısız oldu.":
    "'{1}' failed for PM2 '{0}'.",
  "PM2 log okuma zaman aşımına uğradı.":
    "Reading the PM2 log timed out.",
  "PM2 veya log dosyası bulunamadı.":
    "PM2 or its log file was not found.",
  "Web yığını sağlayıcı tespiti zaman aşımına uğradı.":
    "Detecting the web stack provider timed out.",
  "Web yığını tespit edilmedi":
    "No web stack detected",
  "Bu sunucuda aaPanel, Nginx, Caddy, MariaDB/PostgreSQL veya PM2 tespit edilmedi. Paket Kataloğu üzerinden kurulum yapabilirsiniz.":
    "aaPanel, Nginx, Caddy, MariaDB/PostgreSQL and PM2 were not detected on this server. You can install them from the Package Catalog.",
  "Bu sunucuda desteklenen bir web sunucusu bulunamadı.":
    "No supported web server was found on this server.",
  "Bu sunucuda desteklenen bir veritabanı motoru bulunamadı.":
    "No supported database engine was found on this server.",
  "Bu sunucuda SSL yönetimi desteklenmiyor.":
    "SSL management is not supported on this server.",
  "Bu sunucuda FTP yönetimi desteklenmiyor.":
    "FTP management is not supported on this server.",
  "Bu sunucuda PM2 yönetimi desteklenmiyor.":
    "PM2 management is not supported on this server.",

  // webstack/native_linux.rs
  "Linux web yığını keşfi zaman aşımına uğradı.":
    "Linux web stack discovery timed out.",
  "Nginx site oluşturma zaman aşımına uğradı.":
    "Creating the Nginx site timed out.",
  "Nginx sitesi '{0}' oluşturuldu ve etkinleştirildi.":
    "Nginx site '{0}' was created and enabled.",
  "Nginx yapılandırma testi başarısız olduğu için değişiklik otomatik geri alındı.":
    "The Nginx configuration test failed, so the change was rolled back automatically.",
  "Nginx sitesi '{0}' oluşturulamadı.":
    "Could not create the Nginx site '{0}'.",
  "Caddyfile siteleri şu an yalnızca salt-okunur görüntülenebilir.":
    "Caddyfile sites are currently view-only.",
  "Nginx site durumu değiştirilirken zaman aşımı.":
    "Changing the Nginx site status timed out.",
  "'{0}' sitesi etkinleştirildi.":
    "Site '{0}' enabled.",
  "'{0}' sitesi devre dışı bırakıldı.":
    "Site '{0}' disabled.",
  "nginx -t başarısız olduğu için önceki durum geri yüklendi.":
    "nginx -t failed, so the previous state was restored.",
  "'{0}' site durumu değiştirilemedi.":
    "Could not change the status of site '{0}'.",
  "Nginx site silinirken zaman aşımı.":
    "Deleting the Nginx site timed out.",
  "nginx -t başarısız olduğu için site yapılandırması ve sembolik bağ geri yüklendi.":
    "nginx -t failed, so the site configuration and symbolic link were restored.",
  "Site yapılandırması okunurken zaman aşımı.":
    "Reading the site configuration timed out.",
  "Yapılandırma dosyası bulunamadı.":
    "Configuration file not found.",
  "Sunucuda MariaDB, MySQL veya PostgreSQL istemcisi bulunamadı.":
    "No MariaDB, MySQL or PostgreSQL client was found on the server.",
  "Veritabanı oluşturma zaman aşımına uğradı.":
    "Creating the database timed out.",
  "Veritabanı '{0}' ve kullanıcı '{1}' oluşturuldu.":
    "Database '{0}' and user '{1}' created.",
  "Veritabanı '{0}' oluşturulamadı.":
    "Could not create database '{0}'.",
  "Sunucuda veritabanı istemcisi bulunamadı.":
    "No database client was found on the server.",
  "Veritabanı silme zaman aşımına uğradı.":
    "Deleting the database timed out.",
  "Veritabanı '{0}' silindi.":
    "Database '{0}' deleted.",
  "Veritabanı '{0}' silinemedi.":
    "Could not delete database '{0}'.",
  "Sunucuda desteklenen bir veritabanı motoru bulunamadı.":
    "No supported database engine was found on the server.",
  "Veritabanı yedeği zaman aşımına uğradı.":
    "The database backup timed out.",
  "'{0}' veritabanı yedeklendi.":
    "Database '{0}' backed up.",
  "'{0}' veritabanı yedeklenemedi.":
    "Could not back up database '{0}'.",
  "SSL sertifika yenileme zaman aşımına uğradı.":
    "The SSL certificate renewal timed out.",
  "'{0}' sertifikası yenilendi.":
    "Certificate '{0}' renewed.",
  "'{0}' sertifikası yenilenemedi.":
    "Could not renew certificate '{0}'.",
  "Standart Linux (Nginx) modunda FTP hesabı yönetimi desteklenmiyor; SFTP/Dosya Yöneticisi kullanın.":
    "FTP account management is not supported in standard Linux (Nginx) mode; use SFTP or the file manager.",
  "Standart Linux (Nginx) modunda FTP hesabı yönetimi desteklenmiyor.":
    "FTP account management is not supported in standard Linux (Nginx) mode.",
  "Doğal Linux (Nginx / DB / Certbot)":
    "Native Linux (Nginx / DB / Certbot)",
  "Caddyfile siteleri salt-okunur olarak listelenir.":
    "Caddyfile sites are listed as read-only.",
  "Nginx veya Caddy bulunamadı. Paket Kataloğu üzerinden kurabilirsiniz.":
    "Nginx or Caddy was not found. You can install them from the Package Catalog.",

  // webstack/termux_web.rs
  "Termux web yığını keşfi zaman aşımına uğradı.":
    "Termux web stack discovery timed out.",
  "Termux sitesi için 1024-65535 arasında bir port belirtilmelidir.":
    "A Termux site needs a port between 1024 and 65535.",
  "Termux site oluşturma zaman aşımına uğradı.":
    "Creating the Termux site timed out.",
  "Termux sitesi '{0}' ({1}) oluşturuldu.":
    "Termux site '{0}' ({1}) created.",
  "Nginx testi başarısız olduğu için Termux site dosyası geri alındı.":
    "The Nginx test failed, so the Termux site file was rolled back.",
  "Termux sitesi '{0}' oluşturulamadı.":
    "Could not create the Termux site '{0}'.",
  "Termux site durumu değiştirilirken zaman aşımı.":
    "Changing the Termux site status timed out.",
  "Termux sitesi '{0}' açıldı.":
    "Termux site '{0}' enabled.",
  "Termux sitesi '{0}' kapatıldı.":
    "Termux site '{0}' disabled.",
  "Nginx testi başarısız olduğu için değişiklik geri alındı.":
    "The Nginx test failed, so the change was rolled back.",
  "Termux sitesi '{0}' güncellenemedi.":
    "Could not update the Termux site '{0}'.",
  "Termux site silme zaman aşımına uğradı.":
    "Deleting the Termux site timed out.",
  "Termux sitesi '{0}' silindi.":
    "Termux site '{0}' deleted.",
  "Termux sitesi '{0}' silinemedi.":
    "Could not delete the Termux site '{0}'.",
  "Termux site yapılandırması okunurken zaman aşımı.":
    "Reading the Termux site configuration timed out.",
  "Termux site yapılandırma dosyası bulunamadı.":
    "Termux site configuration file not found.",
  "Termux veritabanı oluşturma zaman aşımına uğradı.":
    "Creating the Termux database timed out.",
  "Termux MariaDB veritabanı '{0}' oluşturuldu.":
    "Termux MariaDB database '{0}' created.",
  "Termux MariaDB veritabanı '{0}' oluşturulamadı.":
    "Could not create the Termux MariaDB database '{0}'.",
  "Termux veritabanı silme zaman aşımına uğradı.":
    "Deleting the Termux database timed out.",
  "Termux veritabanı '{0}' silindi.":
    "Termux database '{0}' deleted.",
  "Termux veritabanı '{0}' silinemedi.":
    "Could not delete the Termux database '{0}'.",
  "Termux veritabanı yedeği zaman aşımına uğradı.":
    "The Termux database backup timed out.",
  "Termux '{0}' veritabanı yedeklendi.":
    "Termux database '{0}' backed up.",
  "Termux '{0}' veritabanı yedeklenemedi.":
    "Could not back up the Termux database '{0}'.",
  "Termux yerel sunucusunda Certbot/SSL yenileme desteklenmiyor.":
    "Certbot/SSL renewal is not supported on the local Termux server.",
  "Termux ortamında FTP hesabı yönetimi desteklenmiyor.":
    "FTP account management is not supported on Termux.",
  "Termux siteleri 1024-65535 arası ayrılmamış portlarda çalışır (8022, 8080, 8090 ve 7681 ayrılmıştır).":
    "Termux sites run on unreserved ports between 1024 and 65535 (8022, 8080, 8090 and 7681 are reserved).",

  // ssh/mock.rs
  "Sunucu adresi boş olamaz":
    "Server address cannot be empty",
  "Aktif SSH bağlantısı bulunamadı":
    "No active SSH connection found",

  // sunucuda çalışan betiklerin iletileri
  "crontab bulunamadı (Termux için: pkg install cronie)":
    "crontab not found (on Termux: pkg install cronie)",
  "Etkin olmayan SSH ayarı: {0}":
    "SSH setting not in effect: {0}",
  "Servis dizini bulunamadı: {0}":
    "Service directory not found: {0}",
  "PM2 kurulu değil":
    "PM2 is not installed",
  "Nginx kurulu değil":
    "Nginx is not installed",
  "Certbot kurulu değil":
    "Certbot is not installed",
  "MariaDB/MySQL kurulu değil":
    "MariaDB/MySQL is not installed",
  "mariadb-dump/mysqldump kurulu değil":
    "mariadb-dump/mysqldump is not installed",
  "Bu isimde bir site yapılandırması zaten mevcut.":
    "A site configuration with this name already exists.",
  "Site dosyası bulunamadı.":
    "Site file not found.",
  "Site zaten devre dışı.":
    "The site is already disabled.",
  "Kapalı site dosyası bulunamadı.":
    "Disabled site file not found.",
  "Etkin site dosyası bulunamadı.":
    "Enabled site file not found.",
};
