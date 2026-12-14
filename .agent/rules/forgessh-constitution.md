---
trigger: always_on
description: ForgeSSH mimari sınırları, İsviçre Endüstriyel (Anti-AI) tasarım yasakları ve fazlı geliştirme anayasası.
---

# ForgeSSH Proje Anayasası

Bu projede tek gerçek kaynak kök dizindeki `SPEC.md` dosyasıdır. Herhangi bir mimari karar, yeni sayfa, bileşen veya backend modülü yazmadan önce `SPEC.md` ile uyumu doğrula.

## 1. Kaynaklar ve Salt Okunur Sınırlar
- **Teknik Şartname:** `SPEC.md` (fazlar, sayfalar ve modüller buradan okunur).
- **Görsel Referanslar:** `docs/design-reference.html`, `docs/ref-light.png` ve `docs/ref-dark.png`.
- `docs/` klasörü kesinlikle **salt okunurdur**; içindeki dosyaları değiştirme veya `design-reference.html` içindeki tek dosyalık vanilla JS / sahte verileri `src/` içine doğrudan kopyalama.

## 2. Mimari Kırmızı Çizgiler
- **Yığın:** Tauri v2 (Rust backend) + React + TypeScript + Vite + Tailwind CSS + `xterm.js`. Electron kesinlikle kullanılmaz.
- **SSH Soyutlaması:** Tüm SSH işlemleri Rust tarafında `SshTransport` trait'i arkasında yaşar. Üretimde gerçek `russh` bağlantısı çalışır; arayüz/geliştirme testleri izole `MockSshTransport` içinde tutulur. Gerçek SSH komutlarını asla sahte verilerle geçiştirme.
- **Tahribatsız Keşif (Non-Destructive):** Mevcut kurulu sunucular asla sıfırlanmaz. Önce OS, donanım, açık portlar ve kurulu yazılımlar algılanır; işlemler idempotent kurgulanır.
- **Reçete Ayrımı:** Paket kurulum komutları kesinlikle React veya Rust koduna gömülmez; yalnızca kök dizindeki `/recipes/*.yaml` şemasından okunur.
- **Sıfır Güven & Kapsam:** SSH anahtarları ve parolalar yalnızca yerel şifreli kasada (OS Keychain / AES-256-GCM) saklanır, buluta gönderilmez. MVP kapsamı yalnızca Ubuntu 22.04/24.04 ve Debian 12'dir.

## 3. Tasarım Yasakları (Anti-AI) ve Görsel Standart
Arayüz **İsviçre Endüstriyel / Teknik Manuel (Braun & Teenage Engineering)** estetiğine birebir uymalıdır. Arayüz dili **Türkçe**dir.

### KESİN YASAKLAR (İhlal Edilemez):
- Koyu lacivert, mor, indigo, neon camgöbeği (cyan) varsayılan AI paletleri YASAK.
- Glassmorphism (`backdrop-blur`), neon parlamalar, yumuşak/yaygın `box-shadow` efektleri YASAK.
- Yuvarlak/şişkin kartlar (`rounded-xl`, `rounded-2xl`, `rounded-full` hap butonlar) YASAK.
- Süslü gradient arka planlar ve arayüz ikonu olarak **emoji** kullanımı YASAK (yalnızca 1.5px stroke teknik çizgi ikonları kullanılır).
- `Inter`, `Roboto`, `Poppins` gibi jenerik fontlar YASAK.

### ZORUNLU GÖRSEL KURALLAR:
- **Temalar (`T` kısayolu):** Varsayılan açık tema **ATÖLYE** (`#F4F2EC` / `#EBE8DF` zemin, `#181816` mürekkep, `#D6D2C7` 1px sınır); koyu tema **KARBON** (`#141413` / `#1C1C1A` zemin, `#ECEAE2` mürekkep, `#2E2E2B` 1px sınır).
- **Vurgu & Durum:** Ana aksiyon ve kuyruk için Sinyal Vermilyonu (`#D9411E`), sağlıklı/kurulu için Mat Zeytin (`#2E6F40`), çakışma/dikkat için Teknik Okr (`#B87A14`).
- **Tipografi:** Başlıklar `Archivo`, arayüz `IBM Plex Sans`, metrik/IP/port/terminal/YAML/sayfa numaraları `IBM Plex Mono` (`tabular-nums`).
- **Geometri & Kuyruk:** Tüm bileşenlerde keskin `2px` köşe, `1px` kılcal sınır çizgileri ve kritik uyarılarda taramalı uyarı bandı (hazard stripe). Kurulum Kuyruğu her zaman 3 noktadan erişilebilir olur: sol menü (`04 / Kurulum Kuyruğu`), üst çubuk (`KUYRUK [ N ] ↗ [Q]`) ve paket ekleme bildirim çubuğu.

## 4. Fazlı Çalışma ve Doğrulama Disiplini
- `SPEC.md` içindeki 4 fazı sırayla uygula; bir faz için açık kullanıcı onayı almadan sonraki faza geçme.
- Her fazın başında yalnızca o fazın dosya ve uygulama planını sun.
- Arayüz değişikliği yapılan her fazın sonunda çıktıyı `docs/design-reference.html` ve ekran görüntüleriyle kıyasla; yukarıdaki yasaklardan tek biri bile sızdıysa teslim etmeden temizle.