# ForgeSSH Yol Haritası

Son güncelleme: 22 Aralık 2026. Her fazdan önce onay alınır (bkz. `CLAUDE.md`).

## Durum

- **v0.3.1 ve v0.4:** kod tamam, `main` dalında. Sürüm numarası hâlâ `0.3.0`; etiket ve yayın yapılmadı.
- **Yayın:** en sona bırakıldı. Sürüm numarası, etiket ve release o zaman hazırlanacak.

## Yayından önce

- [ ] Uygulamayı `npm run tauri dev` ile açıp kayıtlı sunucuların kasada durduğunu doğrula (öncesinde kasa klasörünü yedekle).
- [ ] Gerçek bir VPS'te dene: zırhlama, kurulum kuyruğu, durdurma, sistem güncellemesi.
- [ ] macOS Anahtar Zinciri ve Linux Secret Service ile kasa anahtarının taşınmasını dene.
- [ ] Swap'ın yeniden başlatmadan sonra kaldığını ve Nginx Proxy Manager'ın baştan sona kurulduğunu dene.

## v0.5 (sıradaki)

- [ ] Yedekler: zamanlama, indirme, geri yükleme.
- [ ] Dosya aktarımı: yükleme ve indirme.
- [ ] "Yerelde aç": sunucudaki portu SSH tüneliyle bilgisayarda açma.

## Sonrası

- [ ] Docker Compose projelerini yönetme.
- [ ] Birden fazla terminal sekmesi.
- [ ] `~/.ssh/config` dosyasından sunucu alma.

## Bilinen eksikler

- [ ] Kasa bu bilgisayara bağlı; başka bilgisayara taşımak için dışa/içe aktarma yok.
- [ ] Web ve dosya sayfaları root olmayan kullanıcıda sudo kullanmıyor; bazı işlemler yetki hatası verebilir.
