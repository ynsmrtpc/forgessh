/**
 * Türkçe kaynak metin → İngilizce. Yer tutucular: {0}, {1}…
 * {0|package|packages}: sayı 1 ise ilki, değilse ikincisi yazılır.
 */
export const EN: Record<string, string> = {
  // lib/fallbackData
  "Standart VPS Başlangıcım":
    "My Standard VPS Baseline",
  "Yeni sunucularda ilk gün kurulumu için Docker, Compose, UFW, Fail2Ban ve Tailscale temel yığını.":
    "First-day base stack for new servers: Docker, Compose, UFW, Fail2Ban and Tailscale.",
  "PaaS & Konteyner Yığını":
    "PaaS & Container Stack",
  "Tek tıkla uygulama dağıtımı, ilişkisel veritabanı ve bellek içi önbellek için tam PaaS yığını.":
    "Complete PaaS stack: one-click app deployment, a relational database and an in-memory cache.",
  "Güvenlik & Ters Vekil":
    "Security & Reverse Proxy",
  "Otomatik HTTPS sonlandırma, güvenlik duvarı ve kaba kuvvet koruması içeren kenar ağ yığını.":
    "Edge stack with automatic HTTPS termination, a firewall and brute-force protection.",

  // store/useAppStore
  "Kurulum durduruldu":
    "Installation stopped",
  "Bilinmeyen bir hata oluştu.":
    "An unknown error occurred.",
  "Kurulum":
    "Installation",

  // HostKeyChangePanel
  "{0} sunucusunun SSH kimliği değişmiş":
    "The SSH identity of {0} has changed",
  "Sunucuyu yeniden kurduysanız, SSH anahtarlarını yenilediyseniz ya da bu adres artık başka bir cihaza aitse bu beklenen bir durumdur. Böyle bir değişiklik yapmadıysanız onaylamayın: araya giren biri kayıtlı parolanızı ele geçirebilir.":
    "This is expected if you reinstalled the server, regenerated its SSH keys, or if this address now belongs to another device. If you made no such change, do not approve: someone intercepting the connection could capture your saved password.",
  "Kayıtlı kimlik":
    "Saved identity",
  "Şimdi gelen":
    "Received now",
  "Emin olmak için sağlayıcınızın web konsolunda çalıştırın; “Şimdi gelen” değer listede olmalı:":
    "To be sure, run this in your provider's web console; the “Received now” value should be in the list:",
  "Kopyalandı":
    "Copied",
  "Kopyala":
    "Copy",
  "Kaydediliyor...":
    "Saving...",
  "Yeni Kimliğe Güven ve Bağlan":
    "Trust New Identity and Connect",
  "Deneniyor...":
    "Trying...",
  "Tekrar Dene":
    "Try Again",

  // lib/platform
  "canlı":
    "live",
  "az önce":
    "just now",
  "{0} sn önce":
    "{0} s ago",
  "{0} dk önce":
    "{0} min ago",
  "{0} sa önce":
    "{0} h ago",

  // CatalogPage
  "Sunucu ({0})":
    "Server ({0})",
  "Kuyruk ({0})":
    "Queue ({0})",
  "Tümü":
    "All",
  "Kuyruğu Gör ({0})":
    "View Queue ({0})",
  "Termux Paket Modu (pkg):":
    "Termux package mode (pkg):",
  "ve":
    "and",
  "gerektiren reçeteler":
    "recipes are marked as",
  "Sadece Linux":
    "Linux only",
  "olarak kilitlenir. Termux paketlerini Canlı Terminal üzerinden":
    "and locked. Install Termux packages with",
  "ile kurabilirsiniz.":
    "in the Live Terminal.",
  "Paket Reçeteleri Yüklenemedi:":
    "Package Recipes Could Not Be Loaded:",
  "Paket ara":
    "Search packages",
  "Paket, kategori veya port ara":
    "Search by package, category or port",
  "{0} / {1} reçete":
    "{0} / {1} recipes",
  "Sıfırla":
    "Reset",
  "Paket kategorileri":
    "Package categories",
  "YAML reçeteleri yükleniyor...":
    "Loading YAML recipes...",
  "Sonuç bulunamadı":
    "No results found",
  "Seçili kategori veya arama terimiyle eşleşen bir YAML reçetesi yok.":
    "No YAML recipe matches the selected category or search term.",
  "Tüm Reçeteleri Göster":
    "Show All Recipes",
  "Kurulu":
    "Installed",
  "Kuyrukta":
    "Queued",
  "Port çakışması":
    "Port conflict",
  "Desteklenen sistemler: {0}":
    "Supported systems: {0}",
  "En az {0} MB RAM":
    "At least {0} MB RAM",
  "Sürüm: {0}":
    "Version: {0}",
  "{0} kurulum adımı":
    "{0} {0|installation step|installation steps}",
  "Çıkar":
    "Remove",
  "Kuyruğa Ekle":
    "Add to Queue",

  // cron/ScheduleBreakdown
  "İfadenin okunuşu":
    "How the expression reads",
  "Sıradaki çalışmalar":
    "Upcoming runs",
  "Bu ifadeye uyan bir tarih yok; görev hiç çalışmaz.":
    "No date matches this expression; the job never runs.",

  // cron/CronJobRow
  "Ne yapar":
    "What it does",
  "Not":
    "Note",
  "Çıktısı":
    "Output",
  "Çalıştıran":
    "Runs as",
  "Dosya":
    "File",
  "Duraklatıldı":
    "Paused",
  "Sıradaki: {0} ({1})":
    "Next: {0} ({1})",
  "Ayrıntı":
    "Details",
  "Crontab satırı":
    "Crontab line",

  // CronPage
  "Her 5 dk":
    "Every 5 min",
  "Saat başı":
    "Hourly",
  "Her gün 03:00":
    "Daily 03:00",
  "Hafta içi 09:00":
    "Weekdays 09:00",
  "Her Pazar 04:00":
    "Sundays 04:00",
  "Ayın 1'i 05:00":
    "1st of month 05:00",
  "Sunucu açılışında":
    "At server startup",
  "Cron işlemi sırasında beklenmeyen bir hata oluştu.":
    "An unexpected error occurred during the cron operation.",
  "Lütfen geçerli bir cron zamanlama ifadesi girin.":
    "Enter a valid cron schedule expression.",
  "Lütfen çalıştırılacak komutu girin.":
    "Enter the command to run.",
  "Cron görevleri":
    "Cron jobs",
  "Seçili Sunucu Bulunamadı":
    "No Server Selected",
  "Cron görevlerini listelemek, yeni zamanlanmış görev tanımlamak ve sistem zamanlayıcılarını denetlemek için önce Sunucu Kasası üzerinden aktif bir sunucu seçin veya ekleyin.":
    "To list cron jobs, define new ones and inspect system timers, first select or add a server in the Server Vault.",
  "06 / Kasa & Zırhlama Sayfasına Git":
    "Go to 06 / Vault & Hardening",
  "{0} aktif, {1} duraklatılmış görev":
    "{0} active, {1} paused {1|job|jobs}",
  "Sunucu saat dilimi okunamadı, saatler bu bilgisayara göre":
    "Server time zone could not be read; times follow this computer",
  "Saatler sunucuya göre ({0})":
    "Times are in server time ({0})",
  "Yükleniyor...":
    "Loading...",
  "Yenile":
    "Refresh",
  "Yeni Cron Görevi":
    "New Cron Job",
  "Termux Cron (cronie):":
    "Termux cron (cronie):",
  "Android/Termux ortamında":
    "On Android/Termux,",
  "yoktur. Kullanıcı zamanlamaları için":
    "does not exist. User schedules need",
  "(veya":
    "(or",
  ") gerekir.":
    ").",
  "Kapat":
    "Close",
  "Cron görevini düzenle · satır #{0}":
    "Edit cron job · line #{0}",
  "Yeni cron görevi oluştur":
    "Create a new cron job",
  "İptal":
    "Cancel",
  "Hızlı Zamanlama Şablonları":
    "Quick Schedule Templates",
  "Zamanlama (Cron İfadesi)":
    "Schedule (Cron Expression)",
  "Ne zaman çalışır?":
    "When does it run?",
  "Çalıştırılacak Komut":
    "Command to Run",
  "{0}. Çıktısı: {1}.":
    "{0}. Output: {1}.",
  "Görevin adı (listede bu ad görünür)":
    "Job name (shown in the list)",
  "Gece Docker önbellek temizliği":
    "Nightly Docker cache cleanup",
  "Başlangıçta Aktif":
    "Start Enabled",
  "Vazgeç":
    "Cancel",
  "Görevi Kaydet":
    "Save Job",
  "Benim görevlerim":
    "My jobs",
  "Sistem görevleri":
    "System jobs",
  "Son okuma: {0}":
    "Last read: {0}",
  "Kullanıcı crontab görevleri":
    "User crontab jobs",
  "Sıradaki:":
    "Next:",
  "Sunucu crontab kayıtları okunuyor...":
    "Reading the server's crontab entries...",
  "Aktif kullanıcı crontab listesinde henüz tanımlı görev yok.":
    "There are no jobs in this user's crontab yet.",
  "İlk Cron Görevini Ekle":
    "Add Your First Cron Job",
  "Silmeyi Onayla":
    "Confirm Delete",
  "Duraklat":
    "Pause",
  "Etkinleştir":
    "Enable",
  "Düzenle":
    "Edit",
  "Sil":
    "Delete",
  "Bu görevleri işletim sistemi ve kurulu paketler ekler. Burada yalnızca görüntülenir, değiştirilemez.":
    "These jobs are added by the operating system and installed packages. They are view-only here.",
  "Sistem görevleri (/etc/crontab ve /etc/cron.d)":
    "System jobs (/etc/crontab and /etc/cron.d)",
  "Salt-Okunur":
    "Read-Only",
  "/etc/crontab ve /etc/cron.d içinde görev bulunamadı.":
    "No jobs found in /etc/crontab or /etc/cron.d.",

  // DockerPage
  "{0} üzerinde '{1}' işlemi tamamlandı.":
    "'{1}' completed on {0}.",
  "[DOCKER:{0}] Son konteyner logları ({1}):":
    "[DOCKER:{0}] Latest container logs ({1}):",
  "Çalıştırmak için bir konteyner imajı belirtin.":
    "Specify a container image to run.",
  "{0} imajından yeni konteyner başlatıldı.":
    "A new container was started from {0}.",
  "Docker yönetimi":
    "Docker management",
  "Aktif Sunucu Seçilmedi":
    "No Active Server Selected",
  "Docker konteynerlerini ve yerel imajları yönetmek için önce Sunucu Kasası üzerinden bir sunucu ekleyin veya seçin.":
    "To manage Docker containers and local images, first add or select a server in the Server Vault.",
  "{0} çalışan, {1} durdurulmuş konteyner":
    "{0} running, {1} stopped {1|container|containers}",
  "Yenileniyor...":
    "Refreshing...",
  "Formu Kapat":
    "Close Form",
  "Yeni Konteyner Çalıştır":
    "Run New Container",
  "02 / Paket Kataloğu'ndan Kur":
    "Install from 02 / Package Catalog",
  "Bu sunucuda Docker kurulu değil.":
    "Docker is not installed on this server.",
  "Konteyner yönetimi için Paket Kataloğu üzerinden Docker Engine reçetesini kurabilirsiniz.":
    "To manage containers, install the Docker Engine recipe from the Package Catalog.",
  "Yeni konteyner çalıştır":
    "Run a new container",
  "İmaj *":
    "Image *",
  "Konteyner Adı (Opsiyonel)":
    "Container Name (Optional)",
  "Port Yönlendirmeleri":
    "Port Mappings",
  "Yeniden Başlatma Politikası":
    "Restart Policy",
  "Ortam Değişkenleri (Satır başına KEY=VALUE)":
    "Environment Variables (KEY=VALUE, one per line)",
  "Hacimler (Satır başına /host:/container)":
    "Volumes (/host:/container, one per line)",
  "Dry-run Docker run komutu önizlemesi":
    "Docker run command preview (dry run)",
  "Temizle":
    "Clear",
  "Çalıştırılıyor...":
    "Running...",
  "Konteyneri Çalıştır":
    "Run Container",
  "Konteynerler ({0})":
    "Containers ({0})",
  "Yerel İmajlar ({0})":
    "Local Images ({0})",
  "Son tarama: {0}":
    "Last scan: {0}",
  "Konteyner envanteri":
    "Container inventory",
  "Ad, ID, imaj veya port ara...":
    "Search by name, ID, image or port...",
  "Çalışan":
    "Running",
  "Durdurulmuş":
    "Stopped",
  "Durum":
    "Status",
  "Konteyner / ID":
    "Container / ID",
  "İmaj":
    "Image",
  "Çalışma Bilgisi":
    "Runtime",
  "Portlar":
    "Ports",
  "Aksiyonlar":
    "Actions",
  "Konteyner listesi sunucudan alınıyor...":
    "Fetching the container list from the server...",
  "Bu sunucuda kayıtlı konteyner bulunamadı.":
    "No containers found on this server.",
  "Arama veya durum filtresine uyan konteyner yok.":
    "No container matches the search or status filter.",
  "Durdur":
    "Stop",
  "Başlat":
    "Start",
  "Yeniden Başlat":
    "Restart",
  "Loglar":
    "Logs",
  "Yerel Docker imajları":
    "Local Docker images",
  "İmaj ID":
    "Image ID",
  "Boyut":
    "Size",
  "Oluşturulma":
    "Created",
  "İşlem":
    "Action",
  "İmaj listesi sunucudan alınıyor...":
    "Fetching the image list from the server...",
  "Bu sunucuda yerel Docker imajı bulunamadı.":
    "No local Docker images found on this server.",
  "Bu İmajla Çalıştır":
    "Run with This Image",
  "Canlı konteyner log kuyusu — {0}":
    "Live container log — {0}",
  "({0} · son 120 satır)":
    "({0} · last 120 lines)",
  "Hata Doktoruna Gönder (05)":
    "Send to Error Doctor (05)",
  "Konteyner logları getiriliyor...":
    "Fetching container logs...",
  "Bu konteyner için gösterilecek log çıktısı bulunmuyor.":
    "There is no log output to show for this container.",

  // editor/languages
  "Düz metin":
    "Plain text",
  "Ayar dosyası":
    "Config file",

  // editor/CodeEditor
  "Bul":
    "Find",
  "Değiştir":
    "Replace",
  "önceki":
    "previous",
  "tümü":
    "all",
  "büyük/küçük harf":
    "match case",
  "tam kelime":
    "whole word",
  "düzenli ifade":
    "regexp",
  "değiştir":
    "replace",
  "tümünü değiştir":
    "replace all",

  // FilesPage
  "Uzak dizin listesi alınamadı.":
    "Could not list the remote directory.",
  "Dosya içeriği okunamadı.":
    "Could not read the file.",
  "Klasör oluşturuldu: {0}":
    "Folder created: {0}",
  "Yeni klasör oluşturulamadı.":
    "Could not create the folder.",
  "Silindi: {0}":
    "Deleted: {0}",
  "Öğe silinirken hata oluştu.":
    "An error occurred while deleting.",
  "Değişiklikler geri alındı.":
    "Changes reverted.",
  " (.forgessh.bak oluşturuldu)":
    " (.forgessh.bak created)",
  "Kaydedildi: {0}{1}":
    "Saved: {0}{1}",
  "Dosya sunucuya yazılamadı.":
    "Could not write the file to the server.",
  "Uzak dosyalar":
    "Remote files",
  "Sunucu seçili değil":
    "No server selected",
  "Aktif SSH sunucusu seçilmedi":
    "No active SSH server selected",
  "Uzak dosya sistemine bağlanmak ve konfigürasyon dosyalarını düzenlemek için önce bir sunucu seçin veya ekleyin.":
    "To connect to the remote file system and edit configuration files, first select or add a server.",
  "Kaydedilmemiş değişiklik":
    "Unsaved change",
  "Yer imleri:":
    "Bookmarks:",
  "Uzak dizin yolu":
    "Remote directory path",
  "Git":
    "Go",
  "Üst Dizin (..)":
    "Parent Directory (..)",
  "Yeni Klasör":
    "New Folder",
  "yeni-klasor-adi":
    "new-folder-name",
  "Oluşturuluyor...":
    "Creating...",
  "Oluştur":
    "Create",
  "Dizin İçeriği":
    "Directory Contents",
  "{0} öğe":
    "{0} {0|item|items}",
  "Dizin okunuyor: {0}...":
    "Reading directory: {0}...",
  "Bu dizin boş.":
    "This directory is empty.",
  "Dizin":
    "Directory",
  "Sil Onayla":
    "Confirm Delete",
  "Konfigürasyon Editörü":
    "Configuration Editor",
  "Değiştirildi":
    "Modified",
  "Değişmedi":
    "Unmodified",
  "Düzenlemek için soldan bir dosya seçin":
    "Select a file on the left to edit it",
  "Kaydetmeden Aç":
    "Open Without Saving",
  "Bu dosyada kaydedilmemiş değişiklikler var. Başka dosya açarsanız kaybolur.":
    "This file has unsaved changes. They will be lost if you open another file.",
  "Dosya sunucudan okunuyor...":
    "Reading the file from the server...",
  "Uzak dosya konfigürasyon editörü":
    "Remote configuration file editor",
  "Satır {0}, sütun {1}":
    "Line {0}, column {1}",
  "{0} satır":
    "{0} {0|line|lines}",
  "Kaydet Ctrl+S · Bul Ctrl+F":
    "Save Ctrl+S · Find Ctrl+F",
  "Satırları kaydır":
    "Wrap lines",
  "Renklendirme dili":
    "Highlighting language",
  "Kaydetmeden önce":
    "First save a",
  "yedeği al":
    "backup",
  "Küçült":
    "Exit Full Screen",
  "Tam Ekran":
    "Full Screen",
  "Geri Al":
    "Undo",
  "Sunucuda Kaydet":
    "Save to Server",
  "Henüz bir dosya açılmadı":
    "No file open yet",
  "Sol taraftaki dizin listesinden bir konfigürasyon dosyası seçerek içeriğini görüntüleyebilir ve güvenli yedekleme ile düzenleyebilirsiniz.":
    "Select a configuration file from the directory list on the left to view it and edit it with a safe backup.",

  // termux/TermuxDevicePanel
  "Bilinmiyor":
    "Unknown",
  "Şarj oluyor":
    "Charging",
  "Deşarj":
    "Discharging",
  "Dolu":
    "Full",
  "Şarj olmuyor":
    "Not charging",
  "AC Adaptör":
    "AC adapter",
  "Kablosuz":
    "Wireless",
  "Pilde":
    "On battery",
  "Termux cihaz durumu alınamadı.":
    "Could not read the Termux device status.",
  "Wake-Lock işlemi başarısız oldu.":
    "The wake-lock operation failed.",
  "Wake-Lock etkinleştirildi.":
    "Wake-lock enabled.",
  "Wake-Lock kapatıldı.":
    "Wake-lock released.",
  "Wake-Lock komutu çalıştırılamadı.":
    "Could not run the wake-lock command.",
  "Termux cihaz, batarya & wake-lock":
    "Termux device, battery & wake-lock",
  "Cihazı Yenile":
    "Refresh Device",
  "Termux:API algılanmadı:":
    "Termux:API not detected:",
  "Canlı batarya ve Wi-Fi verileri için cihazda Termux:API uygulaması ve":
    "Live battery and Wi-Fi data requires the Termux:API app on the device and the",
  "paketi kurulu olmalıdır.":
    "package.",
  "Cihaz bilgisi":
    "Device info",
  "Batarya":
    "Battery",
  "Veri yok":
    "No data",
  "Güç:":
    "Power:",
  "Sıcaklık:":
    "Temperature:",
  "Voltaj:":
    "Voltage:",
  "Sağlık:":
    "Health:",
  "Wi-Fi & ağ":
    "Wi-Fi & network",
  "Bağlı":
    "Connected",
  "Sinyal":
    "Signal",
  "Bağlantı Hızı":
    "Link Speed",
  "Frekans":
    "Frequency",
  "Güncellik":
    "Freshness",
  "Hazır":
    "Ready",
  "Yok":
    "None",
  "Bağlı değil":
    "Not connected",
  "Aktif (tahmin)":
    "Active (estimated)",
  "Kapalı":
    "Off",
  "termux-panel algılandı (~/panel · :8090)":
    "termux-panel detected (~/panel · :8090)",
  "Uygulanıyor...":
    "Applying...",
  "Wake-Lock Aç":
    "Acquire Wake-Lock",
  "Wake-Lock Kapat":
    "Release Wake-Lock",

  // UpdatesPanel
  "Paket listesi hiç yenilenmemiş":
    "Package list has never been refreshed",
  "Paket listesi bugün yenilendi":
    "Package list refreshed today",
  "Paket listesi {0} gün önce yenilendi":
    "Package list refreshed {0} {0|day|days} ago",
  "Sistem güncellemeleri":
    "System updates",
  "{0} güvenlik yaması":
    "{0} {0|security patch|security patches}",
  "Sunucuda apt-get update çalıştırır; paket kurmaz.":
    "Runs apt-get update on the server; installs nothing.",
  "Listeyi Yenile":
    "Refresh List",
  "Sistem güncellemesi ({0} paket)":
    "System update ({0} packages)",
  "Kuyruğa Eklendi":
    "Added to Queue",
  "Güncellemeyi Kuyruğa Ekle":
    "Add Update to Queue",
  "Sunucunun yeniden başlatılması gerekiyor":
    "The server needs a restart",
  ". Uygun bir zamanda terminalden":
    ". At a convenient time, run",
  "çalıştırın.":
    "in the terminal.",
  "Güncellemeler okunuyor...":
    "Reading updates...",
  "Henüz okunmadı.":
    "Not read yet.",
  "Bekleyen güncelleme yok":
    "No pending updates",
  "{0} paket güncellenebilir":
    "{0} {0|package|packages} can be upgraded",
  "açık":
    "on",
  "kapalı":
    "off",
  "{0} · {1} · Otomatik güvenlik güncellemesi {2}":
    "{0} · {1} · Automatic security updates {2}",
  "Güvenlik":
    "Security",
  "Daha az göster":
    "Show less",
  "Tümünü göster ({0})":
    "Show all ({0})",

  // OverviewPage
  "Tarama bekleniyor":
    "Awaiting scan",
  "İlk sunucunuzu ekleyin":
    "Add your first server",
  "Yerel şifreli kasa":
    "Local encrypted vault",
  "Henüz sunucu yok":
    "No servers yet",
  "SSH anahtarınız veya parolanızla ilk sunucunuzu yerel şifreli kasaya ekleyin.":
    "Add your first server to the local encrypted vault with an SSH key or password.",
  "Ubuntu 22.04 / 24.04 · Debian 12 · Tahribatsız keşif":
    "Ubuntu 22.04 / 24.04 · Debian 12 · Non-destructive discovery",
  "2 GB Swap Dosyası (/swapfile)":
    "2 GB Swap File (/swapfile)",
  "Düşük bellek koruması (RAM <= 2048 MB ve Swap = 0 MB)":
    "Low-memory protection (RAM <= 2048 MB and swap = 0 MB)",
  "Salt-okunur tarama: mevcut servislere ve ayarlara dokunulmaz.":
    "Read-only scan: existing services and settings are not touched.",
  "Taranıyor...":
    "Scanning...",
  "Envanteri Yenile":
    "Refresh Inventory",
  "Sunucu Keşfi Başarısız:":
    "Server Discovery Failed:",
  "2 GB Swap Ekle":
    "Add 2 GB Swap",
  "Düşük RAM:":
    "Low RAM:",
  "{0} MB bellek var, swap yok. Kurulumlarda bellek taşmasını önlemek için swap önerilir.":
    "This server has {0} MB of memory and no swap. Swap is recommended so installations do not run out of memory.",
  "{0} çekirdek":
    "{0} {0|core|cores}",
  "Bellek":
    "Memory",
  "Desteklenmiyor":
    "Not supported",
  "Kurulu yazılımlar":
    "Installed software",
  "Kurulu yazılımlar taranıyor...":
    "Scanning installed software...",
  "Tespit edilen kurulu paket bulunmuyor.":
    "No installed packages detected.",
  "Paket":
    "Package",
  "Sürüm":
    "Version",
  "Koruma":
    "Protection",
  "Korumalı":
    "Protected",
  "Dinlenen portlar":
    "Listening ports",
  "Kısıtlı":
    "Restricted",
  "SELinux Port Okuma Kısıtı:":
    "SELinux Port Read Restriction:",
  "Android 10+ güvenlik politikası rootsuz oturumlarda":
    "The Android 10+ security policy blocks access to",
  "okumasını engellediği için açık port listesi alınamıyor. Bu bir bağlantı hatası değildir.":
    "in rootless sessions, so the open port list is unavailable. This is not a connection error.",
  "Port Listesi Alınamadı:":
    "Port List Unavailable:",
  "komutu bulunamadı veya port listesi okunamadı.":
    "was not found, or the port list could not be read.",
  "Dinlenen ağ portları taranıyor...":
    "Scanning listening network ports...",
  "Dinlenen açık port tespit edilmedi.":
    "No listening ports detected.",
  "Protokol":
    "Protocol",
  "Bağlama adresi":
    "Bind address",
  "Süreç":
    "Process",

  // ProfilesPage
  "Profil adı boş bırakılamaz.":
    "Profile name cannot be empty.",
  "En az bir paket reçetesi seçmelisiniz.":
    "Select at least one package recipe.",
  "{0} reçeteden oluşan özel yığın profili.":
    "Custom stack profile with {0} {0|recipe|recipes}.",
  "Yığın profili: {0}":
    "Stack profile: {0}",
  "Kasa üzerinden sunucu seçin":
    "Select a server in the vault",
  "Envanter bekleniyor":
    "Awaiting inventory",
  "Yeni Profil Oluştur":
    "Create New Profile",
  "Linux Yığın Profilleri Kilitli:":
    "Linux Stack Profiles Locked:",
  "Docker, UFW ve Fail2ban içeren Linux profilleri Termux (Android) hedefinde uygulanamaz.":
    "Linux profiles that contain Docker, UFW and Fail2ban cannot be applied to a Termux (Android) target.",
  "Yeni yığın profili oluştur":
    "Create a new stack profile",
  "{0} paket seçili":
    "{0} {0|package|packages} selected",
  "Profil adı *":
    "Profile name *",
  "Örn: Standart VPS Başlangıcım":
    "e.g. My Standard VPS Baseline",
  "Açıklama":
    "Description",
  "Örn: Docker + ters vekil + güvenlik duvarı temel paketi":
    "e.g. Docker + reverse proxy + firewall base package",
  "Reçete kataloğundan paket seçimi ({0} mevcut)":
    "Select packages from the recipe catalog ({0} available)",
  "Tahmini min. RAM: {0} MB":
    "Estimated min. RAM: {0} MB",
  "Port yok":
    "No ports",
  "Oluşturulan profil mevcut sunucu envanterini sıfırlamaz; diff hesabıyla çalışır.":
    "The profile does not reset the server's current inventory; only the difference is installed.",
  "Profili Kaydet":
    "Save Profile",
  "Kayıtlı profil bulunamadı":
    "No saved profiles",
  "Tekrar kullanılabilir sunucu kurulum şablonları oluşturmak için yukarıdaki \"Yeni Profil Oluştur\" düğmesini kullanın.":
    "Use the \"Create New Profile\" button above to create reusable server setup templates.",
  "İlk Profili Oluştur":
    "Create Your First Profile",
  "Yerleşik":
    "Built-in",
  "Özel":
    "Custom",
  "Eksik":
    "Missing",
  "Sunucu profil ile tam uyumlu":
    "The server fully matches this profile",
  "Ek kaynak: ~{0} MB RAM":
    "Additional resources: ~{0} MB RAM",
  "Termux Desteklemiyor":
    "Not Supported on Termux",
  "Tüm Paketler Kurulu":
    "All Packages Installed",
  "{0} Eksik Paketi Kuyruğa Ekle":
    "Queue {0} {0|Missing Package|Missing Packages}",

  // QueuePage
  "2 GB Swap Dosyası (Düşük RAM Koruması)":
    "2 GB Swap File (Low-RAM Protection)",
  "Hata oluştu":
    "Failed",
  "Çalışıyor":
    "Running",
  "Durduruldu":
    "Stopped",
  "Uyarıyla tamamlandı":
    "Completed with warnings",
  "Tamamlandı":
    "Completed",
  "Beklemede":
    "Pending",
  "Kuyruğu Temizle":
    "Clear Queue",
  "Komutu Şimdi Sonlandır":
    "Terminate Command Now",
  "Sonlandırılıyor...":
    "Terminating...",
  "Kurulum çalışıyor...":
    "Installation running...",
  "Planı Sunucuda Çalıştır":
    "Run Plan on Server",
  "Çalışan komut bitince kuyruk duracak. Komut takıldıysa hemen sonlandırabilirsiniz; paket kurulumu yarıda kesilirse sistem paketleri onarım isteyebilir.":
    "The queue will stop when the running command finishes. If it is stuck, you can terminate it now; interrupting a package installation may leave system packages in need of repair.",
  "Çalışan komut sonlandırılıyor, en fazla 20 saniye sürer. Yarıda kalan paket kurulumu için terminalde sudo dpkg --configure -a gerekebilir.":
    "Terminating the running command; this takes up to 20 seconds. If a package installation was interrupted, you may need to run sudo dpkg --configure -a in the terminal.",
  "Bekleyen işlemler":
    "Pending operations",
  "Kurulum kuyruğu şu anda boş":
    "The install queue is empty",
  "Paket Kataloğu üzerinden reçete ekleyebilir veya Genel Bakış ekranından tek tıkla sistem adımlarını kuyruğa alabilirsiniz. Eklenen adımlar burada Dry-Run ön izlemesi ve port çakışma denetiminden geçer.":
    "Add recipes from the Package Catalog, or queue system steps with one click from the Overview page. Queued steps get a dry-run preview and a port conflict check here.",
  "Paket Kataloğuna Git":
    "Go to Package Catalog",
  "Otomatik enjeksiyon":
    "Added automatically",
  "Düşük RAM Koruyucusu:":
    "Low-RAM guard:",
  "Sunucu belleği":
    "The server has",
  "ve aktif Swap":
    "of memory and active swap is",
  ". Kurulum öncesi 1. sıraya 2 GB Swap oluşturma adımı otomatik enjekte edildi.":
    ". A step that creates 2 GB of swap was added to the start of the plan.",
  "Alternatif Port Ata (:{0})":
    "Assign Alternative Port (:{0})",
  "Kuyruktan Çıkar":
    "Remove from Queue",
  "Kuyruktan Çıkar: {0}":
    "Remove from Queue: {0}",
  "Port :{0} çakışması tespit edildi":
    "Port :{0} conflict detected",
  "{0} bu portu sabit kullanır, değiştirilemez.":
    "{0} uses this port permanently; it cannot be changed.",
  "Çakışmalar çözülmeden plan çalıştırılamaz.":
    "The plan cannot run until conflicts are resolved.",
  "Adım sayısı":
    "Steps",
  "Tahmini min. RAM":
    "Estimated min. RAM",
  "Açılacak portlar":
    "Ports to open",
  "Çakışma denetimi":
    "Conflict check",
  "{0} çakışma":
    "{0} {0|conflict|conflicts}",
  "Temiz":
    "Clear",
  "Kuyruktaki reçeteler":
    "Queued recipes",
  "{0} reçete":
    "{0} {0|recipe|recipes}",
  "Portlar: {0}":
    "Ports: {0}",
  "Kaldır":
    "Remove",
  "Dry-run ön izleme (Bash planı)":
    "Dry-run preview (Bash plan)",
  "Plan hesaplanıyor...":
    "Calculating the plan...",
  "{0} adım":
    "{0} {0|step|steps}",
  "Adım {0}":
    "Step {0}",
  "# Doğrulama":
    "# Verification",
  "Canlı kurulum akışı":
    "Live installation output",
  "$ # Plan hazır. Yürütmek için \"Planı Sunucuda Çalıştır\" düğmesini kullanın.":
    "$ # Plan ready. Use the \"Run Plan on Server\" button to execute it.",
  "Kurulum adımında hata tespit edildi. Son loglar AI Hata Doktoru tamponuna aktarıldı.":
    "An error was detected during installation. The latest logs were sent to the AI Error Doctor.",
  "Genel Bakışa Dön (01)":
    "Back to Overview (01)",
  "Kuyruk durduruldu. Tamamlanan adımlar sunucuda kaldı, kalanlar kuyrukta bekliyor.":
    "The queue was stopped. Completed steps remain on the server; the rest are still queued.",
  "Komutlar tamamlandı ancak bazı kurulumlar doğrulanamadı. Ayrıntılar yukarıdaki akışta.":
    "The commands finished, but some installations could not be verified. See the output above for details.",
  "Tüm adımlar tamamlandı ve sunucu envanteri güncellendi.":
    "All steps completed and the server inventory was updated.",

  // termux/TermuxServicesPage
  "Durdu":
    "Stopped",
  "Hata":
    "Error",
  "Uyarı":
    "Warning",
  "Termux runit servis listesi alınamadı.":
    "Could not list the Termux runit services.",
  "Log dosyası okunamadı veya henüz oluşturulmamış.":
    "The log file could not be read or has not been created yet.",
  "{0} log dosyası alınamadı.":
    "Could not read the {0} log file.",
  "{0} üzerinde \"{1}\" başarısız.":
    "\"{1}\" failed on {0}.",
  "{0} için \"{1}\" uygulandı.":
    "\"{1}\" applied to {0}.",
  "{0} için \"{1}\" işlemi başarısız oldu.":
    "\"{1}\" failed for {0}.",
  "Termux servisler":
    "Termux services",
  "Önce Kasadan bir Termux sunucusu seçin.":
    "First select a Termux server in the Vault.",
  "Kasa & Cihaz":
    "Vault & Device",
  "{0} çalışıyor, {1} durdurulmuş, {2} otomatik başlatmada":
    "{0} running, {1} stopped, {2} on autostart",
  "termux-services kurulu değil:":
    "termux-services is not installed:",
  "runit servis yönetimini etkinleştirmek için Termux terminalinde":
    "To enable runit service management, run",
  "çalıştırıp Termux oturumunu tamamen kapatıp yeniden açın.":
    "in the Termux terminal, then fully close and reopen the Termux session.",
  "Runit servis envanteri":
    "Runit service inventory",
  "{0} / {1} servis":
    "{0} / {1} services",
  "Servis adı ara (örn. sshd, nginx, php-fpm)...":
    "Search service name (e.g. sshd, nginx, php-fpm)...",
  "Termux servisi ara":
    "Search Termux services",
  "Otomatik = $SVDIR/<servis>/down dosyasını ekler/siler":
    "Auto = adds/removes the $SVDIR/<service>/down file",
  "Servis":
    "Service",
  "Süre":
    "Uptime",
  "Otomatik":
    "Automatic",
  "Termux servisleri sorgulanıyor...":
    "Querying Termux services...",
  "termux-services dizini bulunamadı.":
    "The termux-services directory was not found.",
  "Görüntülenecek runit servisi bulunamadı.":
    "No runit services to show.",
  "Açık":
    "On",
  "Durduruluyor...":
    "Stopping...",
  "Başlatılıyor...":
    "Starting...",
  "SV log kuyusu":
    "SV log output",
  "Hata Doktoruna Gönder":
    "Send to Error Doctor",
  "Servis logları okunuyor...":
    "Reading service logs...",
  "Bu servis için henüz log kaydı bulunmuyor.":
    "There are no log entries for this service yet.",

  // SystemdPage
  "Systemd servis listesi alınamadı.":
    "Could not list the systemd services.",
  "{0} için journald kayıtları alınamadı.":
    "Could not read journald entries for {0}.",
  "{0} servisi için \"{1}\" komutu uygulandı.":
    "\"{1}\" applied to the {0} service.",
  "[SYSTEMD] {0} — journalctl -n 120 çıktısı":
    "[SYSTEMD] {0} — journalctl -n 120 output",
  "Systemd servisleri":
    "Systemd services",
  "Aktif Sunucu Bağlantısı Gerekli":
    "Active Server Connection Required",
  "Systemd servislerini denetlemek ve journald günlüklerini incelemek için önce Sunucu Kasası üzerinden bir sunucu seçin veya yeni bir bağlantı ekleyin.":
    "To inspect systemd services and journald logs, first select a server in the Server Vault or add a new connection.",
  "06 / Kasa & Zırhlama":
    "06 / Vault & Hardening",
  "Hatalıları Filtrele":
    "Filter Failed",
  "servis şu anda":
    "service(s) currently in the",
  "durumunda. Servis kayıtlarını inceleyip yeniden başlatmanız önerilir.":
    "state. Review the service logs and restart them.",
  "Servis envanteri":
    "Service inventory",
  "{0} / {1} birim":
    "{0} / {1} units",
  "Servis adı veya açıklama ara (örn. nginx, ssh)...":
    "Search service name or description (e.g. nginx, ssh)...",
  "Servis ara":
    "Search services",
  "Hatalı":
    "Failed",
  "Servis Adı":
    "Service Name",
  "Systemd birimleri sorgulanıyor...":
    "Querying systemd units...",
  "Filtre kriterlerine uyan systemd servisi bulunamadı.":
    "No systemd service matches the filter.",
  "Yeniden...":
    "Restarting...",
  "Journald log kuyusu":
    "Journald log output",
  "Hata Doktoruna Gönder (05) →":
    "Send to Error Doctor (05) →",
  "Journald kayıtları okunuyor...":
    "Reading journald entries...",
  "Bu birim için son 120 satırda journald kaydı bulunamadı.":
    "No journald entries found for this unit in the last 120 lines.",

  // lib/terminalPrefs
  "Karbon":
    "Carbon",
  "Orman":
    "Forest",
  "Toprak":
    "Earth",
  "Kâğıt (açık)":
    "Paper (light)",
  "Yüksek kontrast":
    "High contrast",

  // TerminalPage
  "Yerel Kural Motoru (Çevrimdışı)":
    "Local Rule Engine (Offline)",
  "Ollama (Yerel)":
    "Ollama (Local)",
  "LM Studio (Yerel)":
    "LM Studio (Local)",
  "OpenAI Uyumlu API":
    "OpenAI-Compatible API",
  "[forgessh] Yerel kabuk simülatörü oturumu sonlandırıldı.":
    "[forgessh] Local shell simulator session ended.",
  "Kullanılabilir önizleme komutları:":
    "Available preview commands:",
  "İpucu: Docker kurulu değil veya servis etkin değil (Paket Kataloğundan kurabilirsiniz).":
    "Hint: Docker is not installed or the service is not active (you can install it from the Package Catalog).",
  "[önizleme] '{0}' komutu yalnızca gerçek Tauri SSH PTY oturumunda çalıştırılır.":
    "[preview] '{0}' only runs in a real Tauri SSH PTY session.",
  "bash: {0}: komut bulunamadı (önizleme kabuğu — yardım için 'help' yazın)":
    "bash: {0}: command not found (preview shell — type 'help' for help)",
  "Önerilen komut asla otomatik çalıştırılmaz. Komutu terminale yazmak için açıkça onaylamanız gerekir.":
    "A suggested command is never run automatically. You must explicitly approve writing it to the terminal.",
  "Tanılanacak yeterli terminal veya kurulum satırı bulunamadı.":
    "Not enough terminal or installation output to diagnose.",
  "{0} oturumu henüz komut çıktısı üretmedi veya günlük tamponu boş.":
    "The {0} session has produced no command output yet, or its log buffer is empty.",
  "Port çakışması nedeniyle servis dinleme soketi açılamadı.":
    "The service could not open its listening socket because of a port conflict.",
  "Hedef TCP/UDP portu başka bir aktif süreç tarafından tutuluyor. Aynı porta ikinci servis bağlanamıyor.":
    "Another active process holds the target TCP/UDP port. A second service cannot bind to the same port.",
  "Docker daemon soketine erişilemedi.":
    "Could not reach the Docker daemon socket.",
  "Docker servisi çalışmıyor, henüz kurulmamış veya mevcut kullanıcı docker grubuna dahil değil.":
    "The Docker service is not running, is not installed yet, or the current user is not in the docker group.",
  "APT/DPKG paket yöneticisi kilit dosyası meşgul.":
    "The APT/DPKG package manager lock file is busy.",
  "Yarım kalan bir pkg/dpkg süreci kilidi tutuyor olabilir.":
    "An unfinished pkg/dpkg process may be holding the lock.",
  "Arka planda çalışan unattended-upgrades veya yarım kalan bir apt süreci paket kilidini tutuyor.":
    "A background unattended-upgrades run or an unfinished apt process is holding the package lock.",
  "Yetki yetersizliği nedeniyle işlem reddedildi.":
    "The operation was denied due to insufficient privileges.",
  "Android/Termux rootsuz alanda çalışır; /etc veya sistem dizinlerine erişim engellidir. $HOME ve $PREFIX kullanın.":
    "Android/Termux runs without root; /etc and system directories are not accessible. Use $HOME and $PREFIX.",
  "Çalıştırılan komut root veya sudo yetkisi gerektiriyor ya da dosya izinleri kısıtlı.":
    "The command requires root or sudo privileges, or the file permissions are restricted.",
  "Bellek tükenmesi (OOM) belirtisi tespit edildi.":
    "Signs of memory exhaustion (OOM) detected.",
  "{0} üzerinde fiziksel RAM ve swap kapasitesi süreç talebini karşılayamadı.":
    "Physical RAM and swap on {0} could not meet the process's demand.",
  "Disk alanı dolduğu için yazma işlemi başarısız oldu.":
    "The write failed because the disk is full.",
  "Kök dosya sistemi veya /var bölümü %100 doluluğa ulaştı; loglar veya imajlar temizlenmeli.":
    "The root file system or the /var partition is 100% full; clean up logs or images.",
  "{0} incelemesinde servis veya komut hata kaydı saptandı.":
    "A service or command error was found while reviewing {0}.",
  "Son satırlarda başarısız çıkış kodu veya servis başlatma uyarısı görülüyor.":
    "The last lines contain a failing exit code or a service startup warning.",
  "{0} son 50 satır günlük incelemesinde kritik hata imzası bulunmadı.":
    "No critical error signature found in the last 50 log lines of {0}.",
  "Çıktılar olağan sistem akışı içinde görünüyor. İsteğe bağlı olarak kaynak ve port durumu doğrulanabilir.":
    "The output looks like normal system activity. You can optionally check resource and port status.",
  "PTY oturumu açılamadı.":
    "Could not open the PTY session.",
  "[forgessh] Yerel kabuk simülatörü bağlandı -> {0}@{1}:{2} ({3})":
    "[forgessh] Local shell simulator connected -> {0}@{1}:{2} ({3})",
  "[bilgi] Tauri masaüstü derlemesinde bu kanal gerçek SSH PTY oturumuna bağlanır. Yardım için 'help' yazın.":
    "[info] In the Tauri desktop build, this channel connects to a real SSH PTY session. Type 'help' for help.",
  "\r\n[forgessh] Oturum bağlantısı kesildi.":
    "\r\n[forgessh] Session disconnected.",
  "Log analizi sırasında beklenmeyen bir hata oluştu.":
    "An unexpected error occurred during log analysis.",
  "Komutu yazmak için önce aktif bir terminal oturumu bağlayın.":
    "Connect an active terminal session before writing the command.",
  "Önerilen komut aktif terminal satırına yazıldı. Çalıştırmak için terminalde Enter tuşuna basın.":
    "The suggested command was written to the active terminal line. Press Enter in the terminal to run it.",
  "PTY bağlı":
    "PTY connected",
  "Bağlanıyor":
    "Connecting",
  "Bağlantı hatası":
    "Connection error",
  "Web kabuk simülatörü":
    "Web shell simulator",
  "Hata Doktorunu Gizle":
    "Hide Error Doctor",
  "Hata Doktorunu Aç":
    "Open Error Doctor",
  "Oturum":
    "Session",
  "Bağlantıyı Kes":
    "Disconnect",
  "Bağlan":
    "Connect",
  "Ara":
    "Search",
  "Hızlı Teşhis:":
    "Quick Diagnostics:",
  "ls, grep ve komut satırını renklendirir. Yalnızca bu oturumda geçerlidir, sunucudaki dosyalar değişmez.":
    "Colorizes ls, grep and the prompt. Applies to this session only; files on the server do not change.",
  "Kabuğu Renklendir":
    "Colorize Shell",
  "Terminal çıktısında ara":
    "Search terminal output",
  "Bulunamadı":
    "Not found",
  "Önceki":
    "Previous",
  "Sonraki":
    "Next",
  "Kopyala Ctrl+Shift+C · Yapıştır Ctrl+Shift+V":
    "Copy Ctrl+Shift+C · Paste Ctrl+Shift+V",
  "Yazıyı küçült":
    "Decrease font size",
  "Yazıyı büyüt":
    "Increase font size",
  "Terminal renkleri":
    "Terminal colors",
  "Hata doktoru":
    "Error doctor",
  "Komutlar onayınız olmadan çalışmaz":
    "Commands never run without your approval",
  "Tanılama Sağlayıcısı":
    "Diagnosis Provider",
  "API Anahtarı (Ops.)":
    "API Key (Opt.)",
  "Yalnızca yerel oturum":
    "Local session only",
  "Çevrimdışı kural motoru aktif. Harici API veya internet bağlantısı kullanılmaz.":
    "The offline rule engine is active. No external API or internet connection is used.",
  "Son 50 Satır Günlük (Düzenlenebilir)":
    "Last 50 Log Lines (Editable)",
  "Terminal çıktıları ve kurulum günlükleri burada otomatik yakalanır...":
    "Terminal output and installation logs are captured here automatically...",
  "Günlük Analiz Ediliyor...":
    "Analyzing Logs...",
  "Son 50 Satırı Teşhis Et":
    "Diagnose Last 50 Lines",
  "Önerilen komut asla otomatik çalıştırılmaz.":
    "A suggested command is never run automatically.",
  "Özet":
    "Summary",
  "Kök Neden":
    "Root Cause",
  "Önerilen Komut":
    "Suggested Command",
  "Komutu Terminale Yaz (Onaylı)":
    "Write Command to Terminal (Approved)",

  // termux/TermuxSetupPanel
  "Termux cihaz kurulum & güvenlik kontrolü":
    "Termux device setup & security checklist",
  "Linux Day-0 Zırhlama Devre Dışı:":
    "Linux Day-0 Hardening Disabled:",
  "Termux rootsuz Android alanında çalışır;":
    "Termux runs in rootless Android space; the",
  "adımları bu cihazda uygulanmaz.":
    "steps do not apply to this device.",
  "SSH yapılandırması":
    "SSH configuration",
  "Varsayılan kullanıcı / Port":
    "Default user / Port",
  "{0} · :{1} (passwd ile şifre belirlenir)":
    "{0} · :{1} (set a password with passwd)",
  "SSH Açık Anahtar (.pub) Yardımcı Komut Üreticisi (Salt-Okunur)":
    "SSH Public Key (.pub) Helper Command Generator (Read-Only)",
  "SSH Anahtarı Yetkilendirme":
    "SSH Key Authorization",
  "Bu komutu Termux terminalinde çalıştırarak açık anahtarınızı ~/.ssh/authorized_keys dosyasına ekleyebilirsiniz.":
    "Run this command in the Termux terminal to add your public key to ~/.ssh/authorized_keys.",
  "SSH Şifre & Port Kontrolü":
    "SSH Password & Port Check",
  "Parola ile bağlantı kullanacaksanız Termux içinde passwd ile şifre belirleyin; kullanıcı adınızı whoami ile doğrulayın.":
    "If you will connect with a password, set one in Termux with passwd; verify your user name with whoami.",
  "Depolama Erişimi":
    "Storage Access",
  "~/storage/shared ve İndirilenler dizinine erişim için Android depolama iznini bağlar.":
    "Grants the Android storage permission for ~/storage/shared and the Downloads directory.",
  "Arka Plan & Wake-Lock":
    "Background & Wake-Lock",
  "Ekran kapandığında SSH ve runit servislerinin Android tarafından uyutulmasını önler.":
    "Prevents Android from suspending SSH and runit services when the screen turns off.",
  "runit Servis Yöneticisi":
    "runit Service Manager",
  "nginx, sshd, php-fpm, ttyd gibi servisleri ForgeSSH üzerinden yönetmek için termux-services paketini kurup oturumu yeniden başlatın.":
    "To manage services such as nginx, sshd, php-fpm and ttyd from ForgeSSH, install termux-services and restart the session.",

  // VaultHardeningPage
  "Sunucu adı zorunludur.":
    "Server name is required.",
  "Host veya IP adresi zorunludur.":
    "Host or IP address is required.",
  "Port 1 ile 65535 arasında geçerli bir tam sayı olmalıdır.":
    "Port must be a whole number between 1 and 65535.",
  "Kimlik doğrulama türü SSH anahtarına değiştirildi; kaydetmeden önce yeni anahtar dosya yolunu girin.":
    "Authentication was changed to SSH key; enter the new key file path before saving.",
  "SSH anahtar dosya yolu boş bırakılamaz.":
    "SSH key file path cannot be empty.",
  "Kimlik doğrulama türü parolaya değiştirildi; kaydetmeden önce yeni SSH parolasını girin.":
    "Authentication was changed to password; enter the new SSH password before saving.",
  "Parola doğrulaması için parola girilmelidir.":
    "A password is required for password authentication.",
  "{0} bilgileri güncellendi ve envanter yeniden taranıyor.":
    "{0} was updated and its inventory is being rescanned.",
  "{0} yerel kasaya şifrelenerek kaydedildi ve aktif seçildi.":
    "{0} was encrypted, saved to the local vault and set as active.",
  "Sunucu kasaya kaydedilirken hata oluştu.":
    "An error occurred while saving the server to the vault.",
  "Sunucu kasadan silinirken hata oluştu.":
    "An error occurred while deleting the server from the vault.",
  "SSH açık anahtar kopyalama seçili; lütfen geçerli bir açık anahtar (id_ed25519.pub) yapıştırın.":
    "Copying the SSH public key is selected; paste a valid public key (id_ed25519.pub).",
  "Özel SSH portu 1 ile 65535 arasında geçerli bir tam sayı olmalıdır.":
    "The custom SSH port must be a whole number between 1 and 65535.",
  "Zırhlama planı yalnızca masaüstü uygulamasında üretilir.":
    "The hardening plan is only generated in the desktop app.",
  "Kuyruğa eklenecek en az bir Day-0 zırhlama adımı seçmelisiniz.":
    "Select at least one Day-0 hardening step to queue.",
  "İlk Gün Zırhlama (Day-0)":
    "First-Day Hardening (Day-0)",
  "Anahtar ve parolalar yalnızca bu cihazda, AES-256-GCM ile şifreli saklanır.":
    "Keys and passwords are stored only on this device, encrypted with AES-256-GCM.",
  "Yeni Sunucu":
    "New Server",
  "Kasa açılamadı.":
    "The vault could not be opened.",
  "{0} Kayıtlı sunucularınız silinmedi, ancak bu oturumda gösterilemez ve yeni kayıt yapılamaz. Anahtarlığın kilidini açıp uygulamayı yeniden başlatın.":
    "{0} Your saved servers were not deleted, but they cannot be shown in this session and nothing new can be saved. Unlock the keychain and restart the app.",
  "İşletim sistemi anahtarlığı kullanılamadığı için kasa anahtarı kasayla aynı klasörde duruyor. Bu klasörü kopyalayan biri kasayı açabilir.":
    "The operating system keychain is unavailable, so the vault key is stored in the same folder as the vault. Anyone who copies that folder can open the vault.",
  "Kayıtlı sunucular":
    "Saved servers",
  "Kasada henüz kayıtlı sunucu yok. Aşağıdaki formdan Ubuntu 22.04/24.04, Debian 12 veya Termux (Android) sunucusu ekleyin.":
    "No servers in the vault yet. Use the form below to add an Ubuntu 22.04/24.04, Debian 12 or Termux (Android) server.",
  "Aktif":
    "Active",
  "Düzenleniyor":
    "Editing",
  "SSH Anahtarı":
    "SSH Key",
  "Parola":
    "Password",
  "Seçili":
    "Selected",
  "Seç":
    "Select",
  "Siliniyor...":
    "Deleting...",
  "Sunucuyu düzenle":
    "Edit server",
  "Yeni sunucu ekle":
    "Add new server",
  "Sunucu Tipi":
    "Server Type",
  "Termux varsayılan SSH portu: 8022 · kullanıcı genelde u0_aXXX":
    "Default Termux SSH port: 8022 · user is usually u0_aXXX",
  "Sunucu Adı":
    "Server Name",
  "Örn. POCO Termux Node":
    "e.g. POCO Termux Node",
  "Örn. Üretim API-01":
    "e.g. Production API-01",
  "Host / IP Adresi":
    "Host / IP Address",
  "192.168.1.50 veya sunucu.alanadi.com":
    "192.168.1.50 or server.example.com",
  "SSH Portu":
    "SSH Port",
  "Kullanıcı Adı":
    "User Name",
  "Termux rootsuz çalışır; kullanıcı adını":
    "Termux runs without root; verify the user name with",
  "çıktısıyla (ör.":
    "(e.g.",
  ") kontrol edin.":
    ").",
  "Kimlik Doğrulama Türü":
    "Authentication Type",
  "SSH Anahtarı (key_file)":
    "SSH Key (key_file)",
  "Parola (password)":
    "Password (password)",
  "SSH Özel Anahtar Dosya Yolu":
    "SSH Private Key File Path",
  "Mevcut bilgi korunacak (değiştirmek için girin)":
    "Current value is kept (type to change)",
  "Doğrulama türü değişti: yeni SSH anahtar dosya yolu zorunludur.":
    "Authentication type changed: a new SSH key file path is required.",
  "SSH Parolası":
    "SSH Password",
  "Yerel kasada AES-256-GCM ile şifrelenir":
    "Encrypted with AES-256-GCM in the local vault",
  "Doğrulama türü değişti: yeni SSH parolası zorunludur.":
    "Authentication type changed: a new SSH password is required.",
  "Sudo Parolası (isteğe bağlı)":
    "Sudo Password (optional)",
  "Kayıtlı (değiştirmek için girin)":
    "Saved (type to change)",
  "Boş bırakılırsa SSH parolası kullanılır.":
    "If empty, the SSH password is used.",
  "Kullanıcı sudo için parola istiyorsa girin; kasada şifreli saklanır.":
    "Enter it if the user needs a password for sudo; it is stored encrypted in the vault.",
  "Kaydedince silinecek (vazgeç)":
    "Will be deleted on save (undo)",
  "Kayıtlı sudo parolasını sil":
    "Delete saved sudo password",
  "Kasaya Kaydediliyor...":
    "Saving to Vault...",
  "Değişiklikleri Kaydet":
    "Save Changes",
  "Sunucuyu Kasaya Kaydet":
    "Save Server to Vault",
  "İlk gün zırhlama":
    "First-day hardening",
  "SSH Açık Anahtarını Kopyala":
    "Copy SSH Public Key",
  "Belirtilen açık anahtarı ~/.ssh/authorized_keys dosyasına tekrar etmeyecek biçimde ekler.":
    "Adds the given public key to ~/.ssh/authorized_keys without duplicating it.",
  "Açık Anahtar İçeriği (.pub)":
    "Public Key Content (.pub)",
  "Root Girişini Kısıtla":
    "Restrict Root Login",
  "Root parolasıyla girişi kapatır. Bu sunucuya root ile bağlandığınız için anahtarla giriş açık kalır.":
    "Disables root password login. Key login stays enabled because you connect to this server as root.",
  "Root kullanıcısının SSH üzerinden doğrudan oturum açmasını engeller.":
    "Prevents the root user from logging in directly over SSH.",
  "Parola ile SSH Girişini Kapat":
    "Disable SSH Password Login",
  "PasswordAuthentication ve etkileşimli parola girişini kapatır; yalnızca SSH anahtarı kabul edilir.":
    "Disables PasswordAuthentication and interactive password login; only SSH keys are accepted.",
  "Bu sunucuya parolayla bağlanıyorsunuz. Parola veya root kısıtlaması uygulanmadan önce sunucu kaydını SSH anahtarı kullanacak şekilde düzenleyin.":
    "You connect to this server with a password. Before applying password or root restrictions, edit the server entry to use an SSH key.",
  "Özel SSH Portu Ata":
    "Set a Custom SSH Port",
  "SSH'ı farklı bir porta taşır. Yeni portla giriş doğrulanınca sunucu kaydı da güncellenir.":
    "Moves SSH to another port. Once login on the new port is verified, the server entry is updated too.",
  "Mevcut {0}":
    "Current {0}",
  "Hedef SSH Portu:":
    "Target SSH Port:",
  "UFW Güvenlik Duvarı Varsayılan Kuralları":
    "UFW Firewall Default Rules",
  "Gelen tüm trafiği varsayılan olarak engeller; yalnızca etkin SSH portu ve aşağıdaki izinli portları açar.":
    "Blocks all incoming traffic by default; opens only the active SSH port and the allowed ports below.",
  "İzinli Ek TCP Portları (virgülle ayırın):":
    "Additional Allowed TCP Ports (comma-separated):",
  "Aktif SSH portu ({0}/tcp) kilitlenmeyi önlemek için otomatik olarak izin listesine eklenir.":
    "The active SSH port ({0}/tcp) is always added to the allow list to prevent a lockout.",
  "Fail2ban Kurulumu":
    "Fail2ban Installation",
  "SSH koruma kuralını (jail) kurar ve tekrarlayan başarısız oturum denemelerini engeller.":
    "Installs the SSH jail and blocks repeated failed login attempts.",
  "Otomatik Güvenlik Güncellemeleri":
    "Automatic Security Updates",
  "Ubuntu/Debian güvenlik deposu yamalarını arka planda otomatik uygular.":
    "Applies Ubuntu/Debian security patches automatically in the background.",
  "Üretilecek idempotent komut planı":
    "Idempotent command plan to be generated",
  "SSH veya güvenlik duvarı değişirse ForgeSSH yeni ayarlarla ikinci bir giriş dener. Giriş başarısız olursa eski ayarlar geri yüklenir; bağlantı koparsa sunucu bunu 5 dakika içinde kendisi yapar.":
    "If SSH or the firewall changes, ForgeSSH tries a second login with the new settings. If that login fails, the old settings are restored; if the connection drops, the server restores them itself within 5 minutes.",
  "Ön izleme için bir sunucu ve en az bir zırhlama kuralı seçin.":
    "Select a server and at least one hardening rule for the preview.",
  "Ön izleme yalnızca masaüstü uygulamasında üretilir.":
    "The preview is only generated in the desktop app.",
  "Hedef Sunucu:":
    "Target Server:",
  "Seçilmedi":
    "Not selected",
  "Kuyruğu Aç (04)":
    "Open Queue (04)",
  "Adımlar Üretiliyor...":
    "Generating Steps...",
  "Zırhlama Planını Kuyrukta Güncelle":
    "Update Hardening Plan in Queue",
  "Zırhlama Planını Kuyruğa Ekle":
    "Add Hardening Plan to Queue",

  // webstack/format
  "Statik":
    "Static",
  "SSH tünel · API":
    "SSH tunnel · API",
  "SSH · yerel":
    "SSH · local",
  "Salt-okunur SSH":
    "Read-only SSH",
  "Yerel Linux":
    "Native Linux",
  "Tespit edilmedi":
    "Not detected",
  "Çevrimiçi":
    "Online",

  // webstack/AaPanelConfigPanel
  "aaPanel API anahtarı (api_sk) boş bırakılamaz.":
    "The aaPanel API key (api_sk) cannot be empty.",
  "Panel portu 1 ile 65535 arasında geçerli bir tam sayı olmalıdır.":
    "The panel port must be a whole number between 1 and 65535.",
  "aaPanel API anahtarı yerel kasaya şifrelenerek kaydedildi; SSH tünel modu etkin.":
    "The aaPanel API key was encrypted and saved to the local vault; SSH tunnel mode is on.",
  "aaPanel yapılandırması kaydedilemedi.":
    "Could not save the aaPanel configuration.",
  "aaPanel API anahtarı yerel kasadan silindi; salt-okunur SSH moduna dönüldü.":
    "The aaPanel API key was deleted from the local vault; back to read-only SSH mode.",
  "aaPanel API anahtarı silinemedi.":
    "Could not delete the aaPanel API key.",
  "aaPanel tünel & open API durumu":
    "aaPanel tunnel & open API status",
  "API: Kasada kayıtlı":
    "API: Saved in vault",
  "API anahtarı yok":
    "No API key",
  "Formu Gizle":
    "Hide Form",
  "API Ayarla":
    "Set Up API",
  "Protokol / TLS":
    "Protocol / TLS",
  "BT durumu":
    "BT status",
  "API durumu":
    "API status",
  "Tünel / Giriş yolu":
    "Tunnel / Security entrance",
  "Tünel hazır":
    "Tunnel ready",
  " · Özel":
    " · Custom",
  "direct-tcpip SSH Tüneli:":
    "direct-tcpip SSH Tunnel:",
  "aaPanel portu dış ağa açılmaz; istekler yalnızca":
    "The aaPanel port is not exposed externally; signed requests go only through",
  "üzerinden geçici loopback tünel ile imzalanarak iletilir.":
    "over a temporary loopback tunnel.",
  "Dosyalar":
    "Files",
  "CVE Güvenlik Kuralı:":
    "CVE Security Rule:",
  "Dosya düzenleme için aaPanel dosya yöneticisi kullanılmaz; ForgeSSH":
    "The aaPanel file manager is not used for editing files; use the ForgeSSH",
  "Dosya & Konfigürasyon":
    "Files & Config",
  "modülünü kullanın.":
    "page instead.",
  "Yerel Kasa · aaPanel Open API Kimlik Bilgisi":
    "Local Vault · aaPanel Open API Credentials",
  "Anahtar kaydedildikten sonra bir daha ekranda gösterilmez":
    "The key is never shown again after it is saved",
  "API Anahtarı (api_sk)":
    "API Key (api_sk)",
  "Kasada kayıtlı anahtarı yenilemek için girin":
    "Enter a key to replace the one saved in the vault",
  "aaPanel → Settings → API üzerinden aldığınız anahtar":
    "The key from aaPanel → Settings → API",
  "Panel Portu":
    "Panel Port",
  "Kasaya Kaydet":
    "Save to Vault",
  "Anahtarı Temizle":
    "Clear Key",
  "aaPanel beyaz liste notu: Sunucu yerel loopback (127.0.0.1) izinli olmalıdır":
    "aaPanel allowlist note: the server's local loopback (127.0.0.1) must be allowed",

  // webstack/AppsTab
  "{0} üzerinde {1} başarısız.":
    "{1} failed on {0}.",
  "{0}: {1} tamamlandı.":
    "{0}: {1} completed.",
  "PM2 {0} işlemi başarısız.":
    "PM2 {0} operation failed.",
  "{0} PM2 log çıktısı okunamadı.":
    "Could not read the PM2 log output of {0}.",
  "{0} PM2 logları alınamadı.":
    "Could not fetch the PM2 logs of {0}.",
  "PM2 algılanmadı:":
    "PM2 not detected:",
  "Node.js uygulama süreçlerini yönetmek için sunucuda":
    "To manage Node.js application processes, run",
  "kurulu olmalıdır.":
    "on the server.",
  "PM2 uygulama süreçleri":
    "PM2 application processes",
  "{0} uygulama":
    "{0} {0|app|apps}",
  "PM2 üzerinde kayıtlı uygulama bulunmuyor.":
    "No apps are registered in PM2.",
  "PM2 bu sunucuda kurulu değil.":
    "PM2 is not installed on this server.",
  "Uygulama":
    "App",
  "Restart":
    "Restarts",
  "Aksiyon":
    "Action",
  "Onayla":
    "Confirm",
  "PM2 log çıktısı":
    "PM2 log output",
  "PM2 logları okunuyor...":
    "Reading PM2 logs...",
  "Henüz log kaydı bulunmuyor.":
    "There are no log entries yet.",

  // webstack/DatabasesTab
  "Veritabanı adı zorunludur.":
    "Database name is required.",
  "Veritabanı oluşturulamadı.":
    "Could not create the database.",
  "{0} veritabanı oluşturuldu.":
    "Database {0} created.",
  "Veritabanı oluşturma hatası.":
    "Database creation error.",
  "{0} yedeği alındı.":
    "{0} backed up.",
  "Veritabanı yedekleme hatası.":
    "Database backup error.",
  "{0} veritabanı silindi.":
    "Database {0} deleted.",
  "Veritabanı silme hatası.":
    "Database deletion error.",
  "Pano erişimi engellendi; parolayı elle kopyalayın.":
    "Clipboard access was blocked; copy the password manually.",
  "Gizle":
    "Hide",
  "Oluşturulan Parola (Yalnızca Bir Kez Gösterilir):":
    "Generated Password (Shown Only Once):",
  "Son Yedek (.sql.gz):":
    "Latest Backup (.sql.gz):",
  "Salt-Okunur Mod:":
    "Read-Only Mode:",
  "Veritabanı oluşturma, yedekleme ve silme için aaPanel API anahtarını yerel kasaya ekleyin.":
    "To create, back up and delete databases, add an aaPanel API key to the local vault.",
  "Veritabanları":
    "Databases",
  "Salt-okunur":
    "Read-only",
  "{0} DB":
    "{0} {0|DB|DBs}",
  "Yeni Veritabanı":
    "New Database",
  "Veritabanı Adı":
    "Database Name",
  "proje_db":
    "project_db",
  "Kullanıcı (opsiyonel)":
    "User (optional)",
  "Boş bırakılırsa otomatik üretilir":
    "Generated automatically if empty",
  "Parola (opsiyonel)":
    "Password (optional)",
  "Boş bırakılırsa güçlü parola üretilir":
    "A strong password is generated if empty",
  "Veritabanı Oluştur":
    "Create Database",
  "Tespit edilen veritabanı bulunmuyor.":
    "No databases detected.",
  "Veritabanı":
    "Database",
  "Motor":
    "Engine",
  "Kullanıcı / Host":
    "User / Host",
  "Tablo":
    "Tables",
  "Yedekleniyor...":
    "Backing up...",
  "Yedekle (.sql.gz)":
    "Back Up (.sql.gz)",
  "Emin misiniz?":
    "Are you sure?",
  "Kalıcı Sil":
    "Delete Permanently",
  "salt-okunur":
    "read-only",

  // webstack/SitesTab
  "Site adı zorunludur.":
    "Site name is required.",
  "Proxy hedef adresi (örn. http://127.0.0.1:3000) zorunludur.":
    "A proxy target address (e.g. http://127.0.0.1:3000) is required.",
  "Site oluşturulamadı.":
    "Could not create the site.",
  "{0} sitesi oluşturuldu.":
    "Site {0} created.",
  "Site oluşturma işlemi başarısız oldu.":
    "Site creation failed.",
  "Site durumu değiştirilemedi.":
    "Could not change the site status.",
  "Site durumu güncellenemedi.":
    "Could not update the site status.",
  "Site silinemedi.":
    "Could not delete the site.",
  "Site silme işlemi başarısız oldu.":
    "Site deletion failed.",
  "Site konfigürasyon dosyası okunamadı.":
    "Could not read the site configuration file.",
  "Site konfigürasyonu alınamadı.":
    "Could not fetch the site configuration.",
  "Site oluşturma, açma/kapatma ve silme için yukarıdan aaPanel API anahtarını yerel kasaya kaydedin. Konfigürasyon görüntüleme açıktır.":
    "To create, enable/disable and delete sites, save an aaPanel API key to the local vault above. Viewing configuration is available.",
  "Web siteleri & reverse proxy":
    "Websites & reverse proxy",
  "{0} site":
    "{0} {0|site|sites}",
  "Yeni Site":
    "New Site",
  "Site Adı":
    "Site Name",
  "Alan Adı (Domain)":
    "Domain Name",
  "app.alanadi.com":
    "app.example.com",
  "Port (Öneri: 8081+)":
    "Port (Suggested: 8081+)",
  "Site Tipi":
    "Site Type",
  "Proxy Hedefi":
    "Proxy Target",
  "Kök Dizin (opsiyonel)":
    "Root Directory (optional)",
  "PHP Sürümü":
    "PHP Version",
  "Siteyi Oluştur":
    "Create Site",
  "Termux rootsuz çalıştığı için 1024 altı (80/443) portlar kullanılamaz.":
    "Termux runs without root, so ports below 1024 (80/443) cannot be used.",
  "Kayıtlı web sitesi bulunmuyor.":
    "No websites found.",
  "Site / Alan adı":
    "Site / Domain",
  Tip:
    "Type",
  "Hedef / Dizin":
    "Target / Directory",
  "Pasif":
    "Inactive",
  "SSL · {0}g":
    "SSL · {0}d",
  "SSL aktif":
    "SSL active",
  "Konfig":
    "Config",
  "Aç":
    "Enable",
  "Dosyaları da sil":
    "Delete files too",
  "Site konfigürasyonu (Salt-okunur)":
    "Site configuration (Read-only)",
  "Okunuyor...":
    "Reading...",
  "Konfigürasyon dosyası okunuyor...":
    "Reading the configuration file...",
  "İçerik boş.":
    "The file is empty.",

  // webstack/SslFtpTab
  "{0} SSL yenilemesi başarısız.":
    "SSL renewal failed for {0}.",
  "{0} SSL sertifikası yenilendi.":
    "SSL certificate for {0} renewed.",
  "SSL sertifikası yenilenemedi.":
    "Could not renew the SSL certificate.",
  "FTP kullanıcı adı zorunludur.":
    "FTP user name is required.",
  "FTP hesabı oluşturulamadı.":
    "Could not create the FTP account.",
  "{0} FTP hesabı oluşturuldu.":
    "FTP account {0} created.",
  "FTP hesabı oluşturma hatası.":
    "FTP account creation error.",
  "{0} FTP hesabı silinemedi.":
    "Could not delete FTP account {0}.",
  "{0} FTP hesabı silindi.":
    "FTP account {0} deleted.",
  "FTP hesabı silme hatası.":
    "FTP account deletion error.",
  "SSL Süre Uyarısı:":
    "SSL Expiry Warning:",
  "sertifikanın bitimine":
    "certificate(s) expire in",
  "14 gün":
    "14 days",
  "veya daha az kaldı.":
    "or less.",
  "SSL / TLS sertifikaları":
    "SSL / TLS certificates",
  "Yenileme kapalı":
    "Renewal unavailable",
  "{0} sertifika":
    "{0} {0|certificate|certificates}",
  "Termux ortamında yerel SSL sertifikası taranmadı; harici tünel/reverse-proxy önerilir.":
    "Local SSL certificates are not scanned on Termux; an external tunnel or reverse proxy is recommended.",
  "Tespit edilen SSL sertifikası bulunmuyor.":
    "No SSL certificates detected.",
  "Alan adı":
    "Domain",
  "Sağlayıcı":
    "Issuer",
  "Bitiş tarihi":
    "Expiry date",
  "Kalan süre":
    "Time left",
  "Dosya yolu":
    "File path",
  "Süresi doldu ({0}g)":
    "Expired ({0}d)",
  "{0} gün":
    "{0} {0|day|days}",
  "FTP Parolası ({0}):":
    "FTP Password ({0}):",
  "FTP hesapları":
    "FTP accounts",
  "{0} hesap":
    "{0} {0|account|accounts}",
  "Yeni FTP":
    "New FTP",
  "FTP Kullanıcı Adı":
    "FTP User Name",
  "FTP Hesabı Oluştur":
    "Create FTP Account",
  "Kayıtlı FTP hesabı bulunmuyor.":
    "No FTP accounts found.",
  "Kullanıcı":
    "User",
  "Kök dizin":
    "Root directory",

  // WebStackPage
  "Web & veritabanı envanteri alınamadı.":
    "Could not fetch the web & database inventory.",
  "Siteler, DB & PM2":
    "Sites, DB & PM2",
  "Web & Veritabanı":
    "Web & Databases",
  "Web sitelerini, veritabanlarını, SSL sertifikalarını, aaPanel tünelini veya PM2 uygulamalarını yönetmek için önce Sunucu Kasası üzerinden bir sunucu ekleyin veya seçin.":
    "To manage websites, databases, SSL certificates, the aaPanel tunnel or PM2 apps, first add or select a server in the Server Vault.",
  "Veritabanı: {0}":
    "Database: {0}",
  "hazır":
    "ready",
  "{0} üzerindeki web sunucusu, veritabanı, SSL ve PM2 envanteri taranıyor...":
    "Scanning the web server, database, SSL and PM2 inventory on {0}...",
  "Web yığını tespit edilmedi":
    "No web stack detected",
  "Kurulum gerekli":
    "Installation needed",
  "Nginx, Caddy, MariaDB, PM2 veya aaPanel bulunamadı":
    "Nginx, Caddy, MariaDB, PM2 or aaPanel not found",
  "Bu sunucuda desteklenen bir web sunucusu veya kontrol paneli tespit edilmedi.":
    "No supported web server or control panel was detected on this server.",
  "02 / Paket Kataloğu":
    "02 / Package Catalog",
  "üzerinden Nginx, Caddy, MariaDB/PostgreSQL, PM2 veya aaPanel kurulumunu kuyruğa ekleyebilirsiniz.":
    "lets you queue Nginx, Caddy, MariaDB/PostgreSQL, PM2 or aaPanel for installation.",
  "02 / Paket Kataloğu Sayfasına Git":
    "Go to 02 / Package Catalog",
  "{0} SSL sertifikasının süresi 14 gün içinde doluyor.":
    "{0} {0|SSL certificate|SSL certificates} will expire within 14 days.",
  "Web ve Veritabanı Sekmeleri":
    "Web and Database Tabs",
  "Siteler":
    "Sites",
  "SSL Sertifikaları":
    "SSL Certificates",
  "PM2 Uygulamaları":
    "PM2 Apps",
  "Teknik notlar":
    "Technical notes",

  // CodeEditor, ipc
  sonraki: "next",
  kapat: "close",
  "Uygulama içi güncelleme yalnızca masaüstü uygulamasında desteklenir.":
    "In-app updates are only supported in the desktop app.",

  // süreler (platform.ts)
  "{0} sn": "{0} s",
  "{0} dk": "{0} min",
  "{0} sa": "{0} h",
  "{0} sa {1} dk": "{0} h {1} min",
  "{0} g": "{0} d",
  "{0} g {1} sa": "{0} d {1} h",

  // cronCommand ve reçeteler
  "{0} kullanıcısı olarak çalışır":
    "Runs as user {0}",
  "Önceki çalışma bitmediyse bu tur atlanır":
    "Skipped if the previous run has not finished",
  "Önceki çalışma bitene kadar bekler":
    "Waits for the previous run to finish",
  "En fazla {0} sürebilir":
    "Can take at most {0}",
  "Sunucuyu yormamak için düşük öncelikle çalışır":
    "Runs at low priority to keep the load down",
  "{0} dakika":
    "{0} {0|minute|minutes}",
  "{0} saat":
    "{0} {0|hour|hours}",
  "{0} saniye":
    "{0} {0|second|seconds}",
  "Saatlik bakım betiklerini çalıştırır ({0})":
    "Runs the hourly maintenance scripts ({0})",
  "Günlük bakım betiklerini çalıştırır ({0})":
    "Runs the daily maintenance scripts ({0})",
  "Haftalık bakım betiklerini çalıştırır ({0})":
    "Runs the weekly maintenance scripts ({0})",
  "Aylık bakım betiklerini çalıştırır ({0})":
    "Runs the monthly maintenance scripts ({0})",
  "{0} servisini yeniden başlatır":
    "Restarts the {0} service",
  "{0} servisinin ayarlarını yeniden yükler":
    "Reloads the settings of the {0} service",
  "{0} servisini başlatır":
    "Starts the {0} service",
  "{0} servisini durdurur":
    "Stops the {0} service",
  "{0} konteynerini yeniden başlatır":
    "Restarts the {0} container",
  "{0} konteynerini başlatır":
    "Starts the {0} container",
  "{0} konteynerini durdurur":
    "Stops the {0} container",
  "SSL sertifikalarını yeniler":
    "Renews SSL certificates",
  "Kullanılmayan Docker verilerini temizler":
    "Cleans up unused Docker data",
  "Docker Compose imajlarını günceller":
    "Updates Docker Compose images",
  "Docker Compose servislerini ayağa kaldırır":
    "Brings Docker Compose services up",
  "Docker Compose servislerini kapatır":
    "Takes Docker Compose services down",
  "Docker Compose servislerini yeniden başlatır":
    "Restarts Docker Compose services",
  "{0} konteynerinde {1} komutunu çalıştırır":
    "Runs {1} in the {0} container",
  "MySQL/MariaDB veritabanı yedeği alır":
    "Backs up a MySQL/MariaDB database",
  "PostgreSQL veritabanı yedeği alır":
    "Backs up a PostgreSQL database",
  "MongoDB veritabanı yedeği alır":
    "Backs up a MongoDB database",
  "PostgreSQL veritabanı bakımı yapar":
    "Runs PostgreSQL database maintenance",
  "{0} ile yedekleme işlemi yapar":
    "Runs a backup operation with {0}",
  "Dosyaları bulut depolamayla eşitler (rclone)":
    "Syncs files with cloud storage (rclone)",
  "Dosyaları başka bir konuma kopyalar ({0})":
    "Copies files to another location ({0})",
  "Dosyaları arşivler (tar)":
    "Archives files (tar)",
  "Sistem paketlerini yükseltir":
    "Upgrades system packages",
  "Paket listesini günceller":
    "Updates the package list",
  "Gereksiz paketleri temizler":
    "Removes unneeded packages",
  "Güvenlik güncellemelerini kurar":
    "Installs security updates",
  "{0} içindeki {1} günden eski dosyaları siler":
    "Deletes files older than {1} {1|day|days} in {0}",
  "{0} içindeki eşleşen dosyaları siler":
    "Deletes matching files in {0}",
  "{0} yolunu siler":
    "Deletes {0}",
  "Laravel zamanlanmış görevlerini tetikler":
    "Triggers Laravel scheduled tasks",
  "Laravel {0} komutunu çalıştırır":
    "Runs the Laravel {0} command",
  "WordPress zamanlanmış görevlerini tetikler":
    "Triggers WordPress scheduled tasks",
  "Nextcloud arka plan görevlerini çalıştırır":
    "Runs Nextcloud background jobs",
  "{0} adresini çağırır":
    "Calls {0}",
  "Sunucu kapalıyken kaçan bakım görevlerini tamamlar":
    "Catches up on maintenance jobs missed while the server was off",
  "Sunucuyu yeniden başlatır":
    "Restarts the server",
  "Sunucuyu kapatır":
    "Shuts down the server",
  "{0} klasöründeki betikleri çalıştırır":
    "Runs the scripts in {0}",
  "Log dosyalarını döndürür ve sıkıştırır":
    "Rotates and compresses log files",
  "Eski sistem loglarını temizler":
    "Cleans up old system logs",
  "Sistem performans istatistiklerini kaydeder (sysstat)":
    "Records system performance statistics (sysstat)",
  "Süresi dolan PHP oturumlarını temizler":
    "Cleans up expired PHP sessions",
  "Dosya sistemini hatalara karşı denetler":
    "Checks the file system for errors",
  "SSD'nin boş alanlarını temizler (trim)":
    "Trims free space on the SSD",
  "RAID disklerini denetler":
    "Checks the RAID disks",
  "Sunucu saatini eşitler":
    "Synchronizes the server clock",
  "Koddaki son değişiklikleri çeker (git pull)":
    "Pulls the latest code changes (git pull)",
  "aaPanel üzerinden tanımlanmış görevi çalıştırır":
    "Runs a job defined in aaPanel",
  "Yedekleme betiğini çalıştırır: {0}":
    "Runs a backup script: {0}",
  "Temizlik betiğini çalıştırır: {0}":
    "Runs a cleanup script: {0}",
  "Sertifika betiğini çalıştırır: {0}":
    "Runs a certificate script: {0}",
  "Kontrol betiğini çalıştırır: {0}":
    "Runs a check script: {0}",
  "Eşitleme betiğini çalıştırır: {0}":
    "Runs a sync script: {0}",
  "Rapor betiğini çalıştırır: {0}":
    "Runs a report script: {0}",
  "Betiği çalıştırır: {0}":
    "Runs a script: {0}",
  "{0} komutunu çalıştırır":
    "Runs the {0} command",
  "Kaydedilmez, atılır":
    "Discarded, not saved",
  "{0} dosyasının sonuna eklenir":
    "Appended to {0}",
  "{0} dosyasına yazılır, her çalışmada üzerine yazılır":
    "Written to {0}, overwritten on every run",
  "Kaydedilmez; e-posta kuruluysa cron çıktıyı e-postayla yollar":
    "Not saved; if email is set up, cron emails the output",
  "{0} klasöründe çalışır":
    "Runs in {0}",
  "Komutu çalıştırır":
    "Runs the command",
  "Web sunucusu, veritabanı, dosya ve SSL yönetimini tek arayüzde sunan barındırma kontrol paneli.":
    "Hosting control panel that manages the web server, databases, files and SSL in one interface.",
  "Otomatik HTTPS ve ACME sertifika yönetimi sunan modern, düşük bellek tüketimli web sunucusu ve ters vekil.":
    "Modern web server and reverse proxy with automatic HTTPS, ACME certificate management and low memory use.",
  "Kişisel bulut ve ev sunucuları için hafif, Docker destekli web yönetim arayüzü.":
    "Lightweight, Docker-based web management interface for personal clouds and home servers.",
  "Kendi sunucunuzda barındırılan açık kaynaklı, Docker tabanlı PaaS ve uygulama dağıtım platformu.":
    "Open-source, self-hosted PaaS and application deployment platform based on Docker.",
  "Çoklu konteyner tanımları için idempotent docker-compose-plugin eklentisi kurulumu.":
    "Idempotent installation of the docker-compose-plugin for multi-container definitions.",
  "Resmi Docker CE deposundan idempotent Docker Engine, containerd ve CLI kurulumu.":
    "Idempotent installation of Docker Engine, containerd and the CLI from the official Docker CE repository.",
  "Docker Swarm ve Traefik tabanlı, hafif ve açık kaynaklı uygulama dağıtım platformu.":
    "Lightweight, open-source application deployment platform based on Docker Swarm and Traefik.",
  "Kaba kuvvet SSH saldırılarına karşı otomatik IP engelleme sağlayan Fail2Ban kurulumu.":
    "Installs Fail2Ban, which automatically blocks IPs behind brute-force SSH attacks.",
  "Docker Compose ile çalışan, Let's Encrypt otomatik SSL destekli görsel ters vekil yöneticisi.":
    "Visual reverse proxy manager that runs on Docker Compose, with automatic Let's Encrypt SSL.",
  "NodeSource 22 LTS deposu üzerinden Node.js, npm ve Git sürüm kontrol aracı kurulumu.":
    "Installs Node.js and npm from the NodeSource 22 LTS repository, plus Git version control.",
  "Ubuntu ve Debian resmi paket depolarından idempotent PostgreSQL veritabanı sunucusu kurulumu.":
    "Idempotent installation of the PostgreSQL database server from the official Ubuntu and Debian repositories.",
  "Yüksek performanslı bellek içi önbellek ve veri yapısı deposu Redis kurulumu.":
    "Installs Redis, a high-performance in-memory cache and data structure store.",
  "WireGuard tabanlı sıfır yapılandırmalı özel mesh ağ bağlantısı için resmi Tailscale kurulumu.":
    "Official Tailscale installation for a zero-configuration private mesh network based on WireGuard.",
  "SSH bağlantısını koruyarak UFW güvenlik duvarını etkinleştiren idempotent temel ağ kuralı kurulumu.":
    "Idempotent base network rules that enable the UFW firewall while keeping the SSH connection open.",
  "UFW Güvenlik Duvarı":
    "UFW Firewall",
  "Sunucu Paneli":
    "Server Panel",
  "Ters Vekil & Web":
    "Reverse Proxy & Web",
  "PaaS & Dağıtım":
    "PaaS & Deployment",
  "Konteyner & Orkestrasyon":
    "Containers & Orchestration",
  "Güvenlik & Ağ":
    "Security & Network",
  "Geliştirme & Runtime":
    "Development & Runtime",
  "Veritabanı & Önbellek":
    "Databases & Cache",
};
