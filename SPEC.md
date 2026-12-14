# PROJE ŞARTNAMESİ: ForgeSSH (Yerel SSH Sunucu Orkestratörü & Kurulum Atölyesi)

Sen kıdemli bir Sistem Mühendisi (Rust/Linux/SSH) ve İsviçre Endüstriyel Tasarım (Dieter Rams / Braun / Teenage Engineering) disiplinine hakim bir Arayüz Mimarısın. Aşağıdaki mimariye, özelliklere ve **kesin tasarım yasaklarına** birebir uyarak **ForgeSSH** masaüstü uygulamasını geliştireceksin.

## 1. PROJE VİZYONU VE TEMEL KURALLAR
ForgeSSH, kullanıcıların kendi bilgisayarlarında çalışan (local-first), sunucularına SSH ile bağlanıp mevcut kurulu sistemleri tahribatsız biçimde keşfeden, paket/yığın (stack) kurulumlarını çakışma kontrolü ve ön izleme (Dry-Run) ile yöneten, canlı terminal ve güvenlik zırhlama sunan hafif bir masaüstü uygulamasıdır.

- **Tahribatsız Keşif (Non-Destructive Discovery):** Mevcut kurulu bir sunucu eklendiğinde sistemi asla sıfırlamaz veya ezmez. Önce işletim sistemini, donanım kaynaklarını, kurulu yazılımları ve açık portları algılar; tüm kurulum kararlarını mevcut duruma göre (idempotent) verir.
- **Sıfır Güven / Sıfır Bulut (Zero-Trust Local):** SSH anahtarları, sunucu IP'leri ve parolalar hiçbir dış sunucuya gönderilmez; kullanıcının cihazında yerel olarak şifrelenmiş kasada (OS Keychain / AES-256-GCM) saklanır.
- **Kapsam Disiplini (MVP):** İlk aşamada yalnızca **Ubuntu 22.04 / 24.04** ve **Debian 12** hedeflenir.

## 2. TEKNOLOJİ YIĞINI VE MİMARİ
- **Masaüstü Kabuğu:** Tauri v2 (Rust backend + hafif yerel webview; Electron kesinlikle kullanılmayacak).
- **Frontend:** React + TypeScript + Vite + Tailwind CSS + `xterm.js` (canlı PTY terminal için).
- **SSH Katmanı (Rust):** `russh` (veya `ssh2`) ile yerel SSH istemcisi; `tokio` üzerinden asenkron komut çalıştırma ve Tauri Event sistemiyle canlı stdout/stderr akışı.
- **Soyutlama Kuralı:** `SshTransport` trait'i yaz. Üretim modunda gerçek SSH bağlantısı çalışsın; geliştirme/arayüz testi için izole bir `MockSshTransport` modu (`--mock` veya ayar bayrağıyla) bulunsun. Gerçek SSH mantığını asla sahte verilerle geçiştirme.
- **Modüler Reçete Motoru (YAML Recipes):** Paket kurulum komutları kesinlikle frontend veya Rust kodunun içine gömülmez. `/recipes/*.yaml` altında standart şemada tutulur:
  - Alanlar: `id`, `name`, `category`, `description`, `supported_os`, `min_ram_mb`, `ports` (ör. `[80, 443]`), `detect_cmd` (kurulu olup olmadığını anlayan komut), `install_steps`, `verify_cmd`, `rollback_cmd`.
  - MVP Paketleri: Docker, Docker Compose, Coolify, Dokploy, CasaOS, aaPanel, Nginx Proxy Manager, Caddy, PostgreSQL, Redis, UFW, Fail2ban, Tailscale, Node.js + Git.

## 3. TASARIM SİSTEMİ VE ANTİ-YAPAY ZEKA YASAKLARI (KRİTİK)
Arayüz sıradan bir SaaS veya "yapay zeka şablonu" gibi görünmemelidir. Estetik dil: **İsviçre Endüstriyel / Teknik Kullanım Kılavuzu (Braun, Teenage Engineering, teknik çizim föyleri).**

### KESİN YASAKLAR (İhlal Edilemez):
- Koyu lacivert, mor, indigo, neon camgöbeği (cyan) varsayılan AI renk paletleri **YASAK**.
- Glassmorphism (`backdrop-blur`), neon parlamalar, yumuşak/yaygın `box-shadow` efektleri **YASAK**.
- Şişkin yuvarlak kartlar (`rounded-xl`, `rounded-2xl`, `rounded-full` hap butonlar) **YASAK**.
- Süslü gradient arka planlar, yüzen dekoratif küreler, pazarlama dili **YASAK**.
- `Inter`, `Roboto`, `Poppins` gibi jenerik fontlar **YASAK**.
- Arayüz ikonu olarak emoji kullanımı **YASAK** (yalnızca keskin 1.5px stroke teknik çizgi ikonları ve monospace indeks işaretçileri kullanılır).

### ZORUNLU GÖRSEL STANDARTLAR:
- **Çift Tema Desteği (`T` kısayolu ve sol alt anahtar ile geçiş):**
  - **ATÖLYE (Varsayılan Açık Tema):** Sıcak arşiv taşı zemin (`#F4F2EC` / `#EBE8DF`), keskin kömür mürekkep (`#181816`), ikincil teknik gri (`#5A5954`), `1px` kılcal ızgara çizgileri (`#D6D2C7`).
  - **KARBON (Koyu Tema):** Mat sıcak kömür zemin (`#141413` / `#1C1C1A`), kırık beyaz mürekkep (`#ECEAE2`), `1px` kılcal sınırlar (`#2E2E2B`).
- **Vurgu ve Durum Renkleri:**
  - Ana Aksiyon / Uyarı / Kuyruk Vurgusu: **Uluslararası Sinyal Vermilyonu (`#D9411E`)**.
  - Kurulu / Sağlıklı Durum: Endüstriyel Mat Zeytin Yeşili (`#2E6F40`).
  - Dikkat / Port Çakışması: Teknik Okr / Kehribar (`#B87A14`).
- **Tipografi:**
  - Başlıklar & Etiketler: `Archivo` (endüstriyel, sıkı takip).
  - Arayüz Metinleri: `IBM Plex Sans`.
  - IP'ler, portlar, RAM/CPU metrikleri, sayaçlar, terminal, YAML ve sayfa numaraları (`01 /`): `IBM Plex Mono` (`font-variant-numeric: tabular-nums`).
- **Geometri:** Tüm bileşenlerde keskin `2px` köşe yarıçapı, `1px` yapısal sınır çizgileri, kritik uyarılar ve çakışmalar için çapraz taramalı teknik uyarı şeritleri (hazard stripes).

## 4. SAYFA MİMARİSİ VE KULLANICI AKIŞI (6 SAYFA + SABİT ŞASİ)
Uygulama dili **Türkçe** olacaktır.

- **Sabit Sol Menü & Üst Şasi Çubuğu:**
  - Sol üstte **Sunucu Değiştirici** (birden fazla sunucu arasında anında geçiş).
  - Numaralı navigasyon: `01 / Genel Bakış`, `02 / Paket Kataloğu`, `03 / Yığın Profilleri`, `04 / Kurulum Kuyruğu`, `05 / Canlı Terminal`, `06 / Kasa & Zırhlama`.
  - **Kuyruğa 3 Noktadan Anında Erişim (Bulunabilirlik Kuralı):**
    1. Sol menüde `04 / Kurulum Kuyruğu` sayfası yanında canlı `[ N ]` sayacı.
    2. Üst şasi çubuğunun en sağında sabit **`KUYRUK [ N ] ↗ [Q]`** butonu (`Q` tuşuyla her yerden açılır).
    3. Katalogdan paket eklendiğinde sağ altta beliren **`Kuyruğa Git (Q) →`** aksiyonlu bildirim çubuğu.

- **Sayfa 01 — Genel Bakış & Envanter (OS Fingerprinting):**
  - Sunucunun `/etc/os-release`, kernel, mimari (`x86_64`/`ARM64`), CPU, RAM, Swap ve disk kullanımını canlı gösterir.
  - `detect_cmd` ile tespit edilen kurulu yazılımları ve dinlenen portları (`ss -tulpn`) teknik tablo halinde listeler.
  - Düşük RAM tespit edilirse (ör. <= 2 GB ve Swap yok) üstte taramalı teknik uyarı bandı çıkarır ve tek tıkla 2 GB Swap oluşturmayı kuyruğa ekletir.

- **Sayfa 02 — Paket Kataloğu:**
  - Kategorize edilmiş YAML reçetelerini gösterir.
  - Seçili sunucuda zaten kurulu olan paketleri `KURULU` rozetiyle işaretler (tekrar kurulmasını önler).
  - Seçili sunucudaki mevcut portlarla veya kuyruktaki diğer paketlerle çakışma varsa (ör. 80/443 portunda aaPanel + Coolify çakışması) kart üzerinde uyarır.

- **Sayfa 03 — Yığın Profilleri (Blueprints):**
  - Kullanıcının tekrar kullanılabilir kurulum paketleri ("Standart VPS Başlangıcım" vb.) oluşturup kaydetmesini sağlar.
  - Profili seçili sunucuya uygulamadan önce mevcut envanterle farkını (diff) hesaplar ve **yalnızca eksik paketleri** kuyruğa ekler.

- **Sayfa 04 — Kurulum Kuyruğu (Özel Sayfa):**
  - **Ön İzleme (Dry-Run):** Çalıştırılacak komutları, açılacak portları ve tahmini kaynak gereksinimini şeffaf biçimde gösterir.
  - **Çakışma Dedektörü ve Çözücü:** 80/443 gibi port çakışmalarını kırmızı/sarı teknik bantla vurgular ve alternatif port atama veya çakışan paketi çıkarma seçeneği sunar.
  - **Düşük RAM Koruyucusu:** Gerekliyse kuyruğun 1. sırasına otomatik Swap oluşturma adımı enjekte eder.
  - **Canlı Çalıştırma Akışı:** "PLANI SUNUCUDA ÇALIŞTIR" dendiğinde adımları sırayla çalıştırır, sağ/alt bölmede canlı monospace log akışı gösterir ve kurulum bitince sunucu envanterini otomatik yeniler.

- **Sayfa 05 — Canlı Terminal & Hata Doktoru:**
  - `xterm.js` üzerinden sunucuya doğrudan tam yetkili interaktif SSH terminali.
  - **Hata Doktoru (Opsiyonel LLM Entegrasyonu):** Kurulum veya komut hata verdiğinde son 50 satır logu yakalar. Kullanıcının kendi belirlediği yerel (Ollama/LM Studio) veya bulut LLM API anahtarına göndererek teşhis ve çözüm komutu önerir. Önerilen komut asla otomatik çalıştırılmaz; kullanıcı onayı gerekir.

- **Sayfa 06 — Sunucu Kasası & İlk Gün Zırhlama (Day-0 Hardening):**
  - Sunucu ekleme/düzenleme (IP, port, kullanıcı, SSH anahtar dosyası veya parola) — yerel şifreli kasa.
  - **Zırhlama Sihirbazı:** SSH anahtarı kopyalama, `PermitRootLogin no` / parola girişini kapatma, özel SSH portu ayarlama, UFW varsayılan duvar kuralları, Fail2ban ve otomatik güvenlik güncellemelerini tek akışta kuyruğa ekler.

## 5. ÇALIŞMA PROTOKOLÜ (FAZLI İLERLEME)
Tüm uygulamayı tek seferde yarım yamalak yazma. Aşağıdaki 4 fazı sırayla uygula ve her fazın sonunda benden onay iste:

1. **Faz 1 — İskelet & Tasarım Sistemi:** Tauri v2 + React + TS + Tailwind kurulumu, klasör yapısı, ATÖLYE/KARBON tema token'ları, tipografi, sabit şasi (sol menü, üst bar, `Q` ve `T` kısayolları) ve örnek YAML reçete şeması.
2. **Faz 2 — Rust SSH Motoru & Keşif:** `SshTransport` trait'i (`russh` + `MockSshTransport`), yerel şifreli kasa, OS fingerprinting, port tarama ve kurulu paket keşfi (Sayfa 01 & 06'nın veri katmanı).
3. **Faz 3 — Reçete Motoru, Kuyruk & Çakışma Dedektörü:** YAML okuyucu, Katalog (Sayfa 02), Yığın Profilleri diff motoru (Sayfa 03), Dry-Run + Port Çakışma Çözücü + Canlı Kurulum Yürütücüsü (Sayfa 04).
4. **Faz 4 — Canlı PTY Terminal, Zırhlama & Hata Doktoru:** `xterm.js` <-> Rust PTY köprüsü (Sayfa 05), Day-0 Hardening reçete üreteci (Sayfa 06) ve opsiyonel Hata Doktoru log analiz modülü.

**Şimdi yalnızca Faz 1'in klasör yapısını, `Cargo.toml` / `package.json` bağımlılıklarını ve örnek 2 adet YAML reçetesini sun; onayımdan sonra kodlamaya başla.**

## 6. GÖRSEL REFERANS VE PORT ETME KURALI
Proje dizinindeki `docs/design-reference.html` dosyası onaylanmış görsel tasarım referansıdır (isteğe bağlı olarak `docs/ref-light.png` ve `docs/ref-dark.png` ekran görüntüleri görsel doğrulama içindir).

- **NE ALINACAK:** CSS değişkenleri (ATÖLYE ve KARBON renk paletleri), tipografi kuralları (`Archivo`, `IBM Plex Sans`, `IBM Plex Mono`), `2px` köşe yarıçapları, `1px` kılcal ızgara çizgileri, taramalı uyarı bantları, 6 sayfalık yerleşim düzeni ve 3 noktalı Kuyruk erişim deneyimi birebir taşınacaktır.
- **NE ALINMAYACAK:** Referans dosyadaki tek sayfalık vanilla JS yapısı, sabitlenmiş sahte veriler (hardcoded mock arrays) ve tek parça CSS yapısı doğrudan kopyalanmayacaktır. Tüm arayüz temiz, modüler React bileşenleri ve Tailwind tema token'ları ile sıfırdan inşa edilecektir.