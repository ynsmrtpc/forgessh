[English README](README.md)

# ForgeSSH — Yerel SSH Sunucu Keşif ve Orkestratör

ForgeSSH, **Tauri v2** (Rust) ve **React 19** (TypeScript) üzerine inşa edilmiş yerel öncelikli (local-first) bir SSH sunucu keşif, paket orkestrasyon ve operasyon atölyesidir. Sunuculara doğrudan SSH ile bağlanır, herhangi bir değişiklik yapmadan önce tahribatsız (non-destructive) envanter keşfi gerçekleştirir, port ve kaynak kısıtlarını Dry-Run ön izlemesiyle doğrular ve YAML tabanlı idempotent kurulumları canlı terminal ile zırhlama akışları eşliğinde yürütür.

Hedef sistemler (MVP): **Ubuntu 22.04 / 24.04** ve **Debian 12**.

---

## Temel Özellikler

| Modül | Yetenek | Teknik Özet |
| :--- | :--- | :--- |
| `01` | **Genel Bakış & Envanter** | `/etc/os-release` ile tahribatsız OS algılama, çekirdek, mimari (`x86_64` / `ARM64`), canlı CPU/RAM/Swap/disk metrikleri, açık portlar (`ss -tulpn`), `detect_cmd` ile kurulu yazılım tespiti ve otomatik Düşük RAM Swap koruması. |
| `02` | **14 YAML Paket Kataloğu** | Harici `/recipes/*.yaml` reçeteleri (`Docker`, `Docker Compose`, `Coolify`, `Dokploy`, `CasaOS`, `aaPanel`, `Nginx Proxy Manager`, `Caddy`, `PostgreSQL`, `Redis`, `UFW`, `Fail2ban`, `Tailscale`, `Node.js + Git`), `KURULU` durum rozetleri ve port çakışma uyarıları. |
| `03` | **Yığın Profilleri (Blueprints)** | Tekrar kullanılabilir sunucu yığın profilleri. Seçili sunucunun mevcut envanteriyle fark (diff) analizi yaparak yalnızca eksik paketleri kuyruğa ekler. |
| `04` | **Kurulum Kuyruğu, Dry-Run & Port Çakışma Çözücü** | Çalıştırılacak komutları, açılacak portları ve RAM gereksinimini önceden şeffaf biçimde listeler. `80`/`443` gibi port çakışmalarını yakalayıp alternatif port atama veya çıkarma seçeneği sunar; gerekirse 1. sıraya Swap adımı ekler, canlı monospace log akışı sağlar ve bitişte envanteri yeniler. 3 noktadan erişilebilir (Sol menü, Üst çubuk `Q`, bildirim çubuğu). |
| `05` | **Canlı `xterm.js` PTY Terminal & Hata Doktoru** | `xterm.js` ile Rust `russh` arasında tam yetkili interaktif SSH PTY terminali. Opsiyonel Hata Doktoru, hata anında son 50 satır logu yakalar ve kullanıcının tanımladığı yerel (Ollama / LM Studio) veya bulut LLM API'sine ileterek teşhis üretir; önerilen komutlar kullanıcı onayı olmadan asla çalıştırılmaz. |
| `06` | **AES-256-GCM Yerel Kasa & İlk Gün Zırhlama** | Sunucu IP, SSH anahtarı ve parolalar için tamamen yerel şifreli kasa (`aes-gcm`). Day-0 Zırhlama sihirbazı; SSH anahtarı kopyalama, `PermitRootLogin no`, parola girişini kapatma, özel SSH portu, UFW varsayılan kuralları, Fail2ban ve otomatik güvenlik güncellemelerini tek akışta kuyruğa ekler. |
| `07` | **Docker Konteyner & İmaj Yönetimi** | Hedef sunucudaki konteyner ve imajları listeleme, başlatma/durdurma/yeniden başlatma ve durum denetimi. |
| `08` | **Cron & Zamanlayıcı** | Uzak sunucudaki zamanlanmış cron görevlerini görüntüleme, denetleme ve yönetme. |
| `09` | **Systemd Servisler & Journald** | `systemd` birim durumlarını inceleme, servis yaşam döngüsü kontrolü ve filtrelenmiş `journald` günlük akışı. |
| `10` | **Uzak Dosya & Konfigürasyon Editörü** | SSH üzerinden uzak sunucu dizinlerini gezme, servis yapılandırma dosyalarını okuma ve düzenleme. |

---

## Mimari ve Güvenlik Modeli

### Teknoloji Yığını
- **Masaüstü Kabuğu:** Tauri v2 (`tauri`, `tokio`, `serde`, `serde_yaml`, `thiserror`)
- **SSH Katmanı:** `SshTransport` trait'i arkasında yerel `russh` SSH istemcisi ve arayüz/entegrasyon testleri için izole `MockSshTransport` modu
- **Frontend:** React 19, TypeScript 5.7, Vite 6, Tailwind CSS 3, Zustand 5, `@xterm/xterm` 6 + `@xterm/addon-fit`
- **Reçete Motoru:** Bildirimsel `/recipes/*.yaml` şeması (`id`, `name`, `category`, `description`, `supported_os`, `min_ram_mb`, `ports`, `detect_cmd`, `install_steps`, `verify_cmd`, `rollback_cmd`) — Rust veya React koduna gömülü kurulum komutu içermez

### Sıfır Bulut Güvenlik Modeli
- **%100 Yerel Çalışma:** Tüm SSH oturumları doğrudan kullanıcının bilgisayarından açılır. Telemetri, aracı sunucu veya bulut kontrol düzlemi yoktur.
- **Şifreli Yerel Kasa:** Özel anahtarlar, parolalar ve bağlantı bilgileri **AES-256-GCM** (`aes-gcm`) ile yerel cihazda şifrelenir ve dışarı aktarılmaz.
- **Açık Operatör Onayı:** Dry-Run planları ve Hata Doktoru önerileri operatör onayı olmadan otomatik yürütülmez.

---

## Tasarım Sistemi ve Dil Desteği

ForgeSSH, **İsviçre Endüstriyel / Teknik Kullanım Kılavuzu** estetiğini (Braun / Teenage Engineering disiplini) uygular:
- **Çift Tema (`T` kısayolu):**
  - **ATÖLYE (Varsayılan Açık Tema):** Sıcak arşiv taşı zemin (`#F4F2EC` / `#EBE8DF`), kömür mürekkep (`#181816`), `1px` kılcal sınırlar (`#D6D2C7`).
  - **KARBON (Koyu Tema):** Mat kömür zemin (`#141413` / `#1C1C1A`), kırık beyaz mürekkep (`#ECEAE2`), `1px` sınır çizgileri (`#2E2E2B`).
- **İşlevsel Renkler:** Ana aksiyon ve kuyruk için Sinyal Vermilyonu (`#D9411E`), sağlıklı/kurulu durumlar için Mat Zeytin (`#2E6F40`), uyarı ve port çakışmaları için Teknik Okr (`#B87A14`) ve kritik uyarılarda taramalı uyarı bandı.
- **Tipografi ve Geometri:** Başlıklarda `Archivo`, arayüzde `IBM Plex Sans`, metrik/IP/port/terminal/loglarda `IBM Plex Mono` (`tabular-nums`); keskin `2px` köşe yarıçapı ve `1px` ızgara çizgileri.
- **TR / EN Otomatik Dil Desteği:** Sistem dilini otomatik algılar ve Türkçe / İngilizce arasında anlık geçiş sunar.

---

## Klavye Kısayolları

| Tuş | İşlev |
| :--- | :--- |
| `1` | `01 / Genel Bakış & Envanter` sayfasına geç |
| `2` | `02 / Paket Kataloğu` sayfasına geç |
| `3` | `03 / Yığın Profilleri` sayfasına geç |
| `4` | `04 / Kurulum Kuyruğu` sayfasına geç |
| `5` | `05 / Canlı Terminal` sayfasına geç |
| `6` | `06 / Kasa & Zırhlama` sayfasına geç |
| `7` | `07 / Docker Yönetimi` sayfasına geç |
| `8` | `08 / Cron & Zamanlayıcı` sayfasına geç |
| `9` | `09 / Systemd & Journald` sayfasına geç |
| `0` | `10 / Uzak Dosya Editörü` sayfasına geç |
| `Q` | Kurulum Kuyruğunu her ekrandan aç |
| `T` | Tema değiştir (`ATÖLYE` / `KARBON`) |

---

## Kurulum ve Çalıştırma

### Gereksinimler
- [Bun](https://bun.sh/) (veya Node.js)
- [Rust](https://www.rust-lang.org/tools/install) (stable araç zinciri) ve Tauri v2 sistem bağımlılıkları

### Komutlar

```bash
# Frontend bağımlılıklarını yükle
bun install

# Tauri masaüstü uygulamasını geliştirme modunda başlat
bun run tauri dev

# Tip denetimi ve frontend üretim derlemesi al
bun run build

# Rust backend birim ve entegrasyon testlerini çalıştır
cargo test --manifest-path src-tauri/Cargo.toml
```

---

## Lisans

Bu proje MIT Lisansı ile lisanslanmıştır — ayrıntılar için [LICENSE](LICENSE) dosyasına bakın.
