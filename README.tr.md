<div align="center">

<img src="public/logo.png" alt="ForgeSSH logosu" width="96" height="96">

# ForgeSSH

**Linux sunucular için yerel öncelikli SSH keşif, paket orkestrasyonu ve zırhlama atölyesi.**

SSH ile bağlan, sunucuda neyin kurulu olduğunu gör, her komutu Dry-Run ile önceden incele; sonra kur, zırhla ve yönet — tek bir masaüstü uygulamasından, araya bulut girmeden.

[![Sürüm](https://img.shields.io/github/v/release/ynsmrtpc/forgessh?include_prereleases&label=s%C3%BCr%C3%BCm)](https://github.com/ynsmrtpc/forgessh/releases)
[![CI](https://github.com/ynsmrtpc/forgessh/actions/workflows/ci.yml/badge.svg)](https://github.com/ynsmrtpc/forgessh/actions/workflows/ci.yml)
[![Lisans: MIT](https://img.shields.io/badge/lisans-MIT-2E6F40.svg)](LICENSE)
![Platformlar](https://img.shields.io/badge/platform-macOS%20%7C%20Windows%20%7C%20Linux-181816)
![Tauri v2](https://img.shields.io/badge/Tauri-v2-24C8DB?logo=tauri&logoColor=white)
![Rust](https://img.shields.io/badge/Rust-stable-000000?logo=rust)
![React 19](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)

[Kurulum dosyaları](#kurulum-dosyaları) · [Özellikler](#özellikler) · [Reçeteler](#reçeteler) · [Güvenlik](#güvenlik-modeli) · [Geliştirme](#geliştirme) · [English](README.md)

</div>

---

## Neden ForgeSSH?

Yeni bir VPS hazırlamak genelde kopyala-yapıştır komut yığını, hangi portun dolu olduğunu tahmin etmek ve bir şeyin bozulmamasını ummak demektir. ForgeSSH bunu görünür ve gözden geçirilebilir bir akışa çevirir:

1. **Keşfet** — sunucunun salt okunur envanteri: işletim sistemi, çekirdek, mimari, CPU/RAM/disk, dinlenen portlar ve kurulu yazılımlar.
2. **Planla** — paket ya da yığın profili seç; ForgeSSH eksik olanı hesaplar, çalışacak komutları, açılacak portları ve gereken belleği Dry-Run ile gösterir.
3. **Çöz** — port çakışmaları (`80`/`443`, `5432` …) ve düşük RAM'li sunucular hiçbir şey çalışmadan yakalanır; portu değiştirmeyi, paketi çıkarmayı ya da swap eklemeyi sen seçersin.
4. **Uygula** — YAML ile tanımlı idempotent kurulum adımları canlı log akışıyla çalışır, ardından doğrulama yapılır ve envanter yenilenir.
5. **Yönet** — aynı sunucuda canlı PTY terminal, Docker, cron, systemd/journald ve uzak dosya düzenleme.

Her şey kendi bilgisayarından çalışır. Sunucuya ajan kurulmaz; hesap ve telemetri yoktur.

**Desteklenen hedefler (MVP):** Ubuntu 22.04 / 24.04 ve Debian 12.

---

## Kurulum dosyaları

Hazır kurulum dosyaları [Releases](https://github.com/ynsmrtpc/forgessh/releases) sayfasında yayımlanır.

| Platform | Paket |
| :--- | :--- |
| macOS (Apple Silicon ve Intel, universal) | `.dmg` |
| Windows 10 / 11 (x64) | `.msi` veya `-setup.exe` |
| Linux (x64) | `.AppImage`, `.deb`, `.rpm` |

> **macOS:** Derlemeler henüz noterden geçirilmedi. Uygulamayı *Applications* klasörüne taşıdıktan sonra
> Gatekeeper karantinasını kaldırmak için bir kez `xattr -cr /Applications/ForgeSSH.app` çalıştır.

---

## Özellikler

| # | Modül | Ne yapar |
| :--- | :--- | :--- |
| `01` | **Genel Bakış & Envanter** | `/etc/os-release` ile tahribatsız işletim sistemi tespiti, çekirdek, mimari (`x86_64` / `ARM64`), canlı CPU/RAM/swap/disk metrikleri, açık portlar (`ss -tulpn`), reçetelerin `detect_cmd` komutuyla kurulu yazılım tespiti düşük RAM swap koruması ve bekleyen apt güncellemeleri (güvenlik yamaları ve gereken yeniden başlatma belirtilir). |
| `02` | **Paket Kataloğu** | 14 YAML reçete: Docker, Docker Compose, Coolify, Dokploy, CasaOS, aaPanel, Nginx Proxy Manager, Caddy, PostgreSQL, Redis, UFW, Fail2ban, Tailscale, Node.js + Git — `KURULU` rozetleri ve port çakışma uyarılarıyla. |
| `03` | **Yığın Profilleri** | Tekrar kullanılabilir sunucu şablonları. Profili seçili sunucuyla karşılaştırır, yalnızca eksikleri kuyruğa ekler. |
| `04` | **Kurulum Kuyruğu & Dry-Run** | Çalıştırmadan önce komutları, portları ve bellek ihtiyacını gösterir. Port çakışmalarını çözer (port değiştir ya da çıkar), gerekirse swap adımı ekler, komut çıktısını satır satır canlı gösterir ve bitince envanteri yeniler. Çalışan kuyruk, o anki komut bitince durdurulabilir ya da komut hemen sonlandırılabilir. Sol menüden, `Q` tuşundan ve bildirimlerden açılır. |
| `05` | **Canlı Terminal & Hata Doktoru** | Tam PTY SSH terminali (`xterm.js` ↔ Rust `russh`). Opsiyonel Hata Doktoru, başarısız adımın son 50 log satırını senin tanımladığın LLM ucuna (Ollama, LM Studio veya bulut API) gönderir. Önerilen düzeltmeler onayın olmadan çalışmaz. |
| `06` | **Kasa & İlk Gün Zırhlama** | Sunucular, anahtarlar, SSH ve sudo parolaları için AES-256-GCM şifreli yerel kasa. Zırhlama sihirbazı: SSH anahtarı kopyalama, root girişini kısıtlama, parola girişini kapatma, özel SSH portu, UFW temel kuralları, Fail2ban, otomatik güvenlik güncellemeleri. SSH ve güvenlik duvarı değişiklikleri ancak ikinci bir giriş başarılı olursa kalıcı olur; olmazsa sunucu en geç 5 dakikada eski ayarlara döner. |
| `07` | **Docker** | Konteynerleri listeleme, başlatma, durdurma, yeniden başlatma; imajları inceleme. |
| `08` | **Cron** | Zamanlanmış görevleri görüntüleme, denetleme ve yönetme. |
| `09` | **Systemd & Journald** | Birim durumları, servis yaşam döngüsü kontrolü ve filtrelenmiş `journald` log akışı. |
| `10` | **Uzak Dosyalar** | SSH üzerinden uzak dosya ve servis yapılandırmalarını gezme ve düzenleme. |

Arayüz **Türkçe ve İngilizce**dir (sistem dilinden otomatik algılanır, çalışırken değiştirilebilir); açık (**ATÖLYE**) ve koyu (**KARBON**) tema ile gelir.

---

## Reçeteler

Kurulumlar kod değil, veridir. Her paket [`recipes/`](recipes) klasöründe bildirimsel bir YAML dosyasıdır; Rust veya React içine gömülü kurulum komutu yoktur.

```yaml
id: redis
name: Redis
category: Veritabanı & Önbellek
description: Yüksek performanslı bellek içi önbellek ve veri yapısı deposu.
supported_os: [ubuntu-22.04, ubuntu-24.04, debian-12]
min_ram_mb: 256
ports: [6379]
detect_cmd: "command -v redis-server >/dev/null 2>&1 && redis-server --version"
install_steps:
  - "sudo apt-get update -qq"
  - "sudo DEBIAN_FRONTEND=noninteractive apt-get install -y redis-server"
  - "sudo systemctl enable --now redis-server"
verify_cmd: "redis-cli ping | grep -q PONG && sudo systemctl is-active redis-server"
rollback_cmd: "sudo systemctl stop redis-server && sudo apt-get purge -y redis-server redis-tools"
```

| Alan | Görevi |
| :--- | :--- |
| `detect_cmd` | Çıkış kodu `0` ise paket kurulu sayılır, planlayıcı tekrar kuyruğa eklemez (idempotentlik). |
| `ports` / `min_ram_mb` | Dry-Run bunlarla port çakışmasını ve düşük belleği yakalar. |
| `install_steps` | Sırayla çalışır; kuyruk ilk hatada durur. Portu `{{port:6379}}` biçiminde yazarsan kullanıcı değiştirebilir; yer tutucusu olmayan port çakışırsa paket yalnızca kuyruktan çıkarılabilir. |
| `verify_cmd` | Kurulumdan sonra çalışır (25 saniyeye kadar yeniden denenir); başarısızlık uyarı olarak gösterilir. |
| `rollback_cmd` | Kurulumun nasıl geri alınacağını tanımlar (reçetede saklanır, otomatik çalıştırılmaz). |

Yeni paket eklemek için `recipes/` klasörüne bir `.yaml` dosyası ekleyip pull request aç.

---

## Güvenlik modeli

- **%100 yerel.** SSH oturumları senin bilgisayarında başlar, doğrudan sunucuna gider. Aracı sunucu, kontrol düzlemi ve telemetri yoktur.
- **Şifreli kasa.** Özel anahtarlar, parolalar ve bağlantı bilgileri **AES-256-GCM** ile şifrelenir; şifreleme anahtarı işletim sisteminin anahtar zincirinde (Windows Kimlik Bilgisi Yöneticisi, macOS Anahtar Zinciri, Linux Secret Service) durur. Anahtar zinciri yoksa anahtar yerel dosyada kalır ve uygulama bunu bildirir. Kasa bu bilgisayara bağlıdır: klasörünü başka yere kopyalamak açmaya yetmez.
- **Sudo parolası komut satırına yazılmaz.** Şifreli SSH kanalından iletilir; komut argümanı olmaz, sunucunun diskine yazılmaz.
- **Hiçbir şey kendiliğinden çalışmaz.** Dry-Run planları ve Hata Doktoru önerileri her zaman açık operatör onayı bekler.
- **Önce oku, sonra yaz.** Keşif salt okunurdur; değişiklik yalnızca kurulum kuyruğu üzerinden yapılır.

---

## Teknoloji yığını

| Katman | Teknoloji |
| :--- | :--- |
| Masaüstü | Tauri v2, Tokio, Serde, `serde_yaml`, `thiserror` |
| SSH | `SshTransport` trait'i arkasında `russh`; arayüz ve entegrasyon testleri için `MockSshTransport` |
| Şifreleme | `aes-gcm`, `keyring` |
| Frontend | React 19, TypeScript 5.7, Vite 6, Tailwind CSS 3, Zustand 5 |
| Terminal | `@xterm/xterm` 6 + `@xterm/addon-fit` |

```
forgessh/
├── recipes/          YAML paket reçeteleri (uygulamayla birlikte paketlenir)
├── src/              React arayüzü (pages, components, hooks, store)
└── src-tauri/src/    Rust çekirdeği
    ├── ssh/          SshTransport trait'i, russh istemcisi, mock, PTY
    ├── discovery/    envanter ve sistem tespiti
    ├── planner/      Dry-Run, fark analizi, çakışma çözümü
    ├── recipes/      YAML reçete yükleyici
    ├── vault/        şifreli kimlik kasası
    ├── hardening/    ilk gün zırhlama adımları
    ├── doctor/       Hata Doktoru (LLM teşhisi)
    └── docker/ cron/ systemd/ files/
```

---

## Klavye kısayolları

| Tuş | İşlev |
| :--- | :--- |
| `1` – `9`, `0` | `01` – `10` modüllerine geç |
| `Q` | Kurulum kuyruğunu her ekrandan aç |
| `T` | Tema değiştir (ATÖLYE / KARBON) |

---

## Geliştirme

**Gereksinimler:** [Bun](https://bun.sh/) (veya Node.js), [Rust](https://www.rust-lang.org/tools/install) stable araç zinciri ve işletim sistemine göre [Tauri v2 ön koşulları](https://v2.tauri.app/start/prerequisites/).

```bash
bun install                                         # frontend bağımlılıkları
bun run tauri dev                                   # masaüstü uygulamasını geliştirme modunda çalıştır
bun run build                                       # tip denetimi + frontend üretim derlemesi
cargo test --manifest-path src-tauri/Cargo.toml     # Rust birim ve entegrasyon testleri
bun run tauri build                                 # bulunduğun işletim sistemi için kurulum dosyası üret
```

Debian/Ubuntu üzerinde ayrıca:

```bash
sudo apt-get install -y libwebkit2gtk-4.1-dev libappindicator3-dev librsvg2-dev patchelf
```

### Sürüm yayımlama

Sürüm etiketi gönder (`git tag v0.1.1 && git push origin v0.1.1`). **Release** iş akışı macOS (universal), Windows ve Linux kurulum dosyalarını derleyip taslak bir sürüme ekler. Bir platform başarısız olur ya da zaman aşımına uğrarsa *Actions → Release → Run workflow* ekranında **platform** alanından yalnızca o platformu seçip yeniden çalıştır; dosyaları aynı taslağa eklenir.

---

## Katkıda bulunma

Issue ve pull request'ler memnuniyetle karşılanır — özellikle yeni reçeteler ve yeni dağıtım desteği.

1. Repoyu fork'la ve bir dal aç.
2. `bun run build` ve `cargo test --manifest-path src-tauri/Cargo.toml` komutlarının geçtiğinden emin ol.
3. Neyi değiştirdiğini ve nasıl test ettiğini anlatan bir pull request aç.

## Katkıda bulunanlar

<table>
  <tr>
    <td align="center">
      <a href="https://github.com/ynsmrtpc">
        <img src="https://github.com/ynsmrtpc.png?size=100" width="80" alt="ynsmrtpc"><br>
        <sub><b>ynsmrtpc</b></sub>
      </a>
    </td>
  </tr>
</table>

## Lisans

[MIT Lisansı](LICENSE) ile yayımlanmıştır.

<sub>Anahtar kelimeler: ssh istemcisi, ssh yöneticisi, sunucu yönetimi, vps kurulumu, sunucu hazırlama, devops, homelab, self-hosted, linux sunucu, ubuntu, debian, docker, coolify, dokploy, caddy, ufw, fail2ban, sunucu güvenliği, tauri, rust, react, masaüstü uygulaması.</sub>
