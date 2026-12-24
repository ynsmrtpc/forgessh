import { describe, expect, test } from "bun:test";
import { explainCommand } from "../src/lib/cronCommand";
import {
  describeSchedule,
  formatRunTime,
  formatTimeUntil,
  nextRuns,
} from "../src/lib/cronSchedule";

describe("describeSchedule", () => {
  test.each([
    ["* * * * *", "Her dakika"],
    ["*/5 * * * *", "Her 5 dakikada bir"],
    ["*/7 * * * *", "Her 7 dakikada bir"],
    ["09,39 * * * *", "Her 30 dakikada bir"],
    ["0 * * * *", "Her saat başı"],
    ["17 * * * *", "Her saatin 17. dakikasında"],
    ["5-55/10 * * * *", "Her 10 dakikada bir"],
    ["0 3 * * *", "Her gün 03:00"],
    ["30 2,14 * * *", "Her gün 02:30 ve 14:30"],
    ["0 */6 * * *", "Her 6 saatte bir (00:00, 06:00, 12:00, 18:00)"],
    ["0 */12 * * *", "Her gün 00:00 ve 12:00"],
    ["0 4 * * 0", "Her Pazar 04:00"],
    ["0 4 * * 7", "Her Pazar 04:00"],
    ["47 6 * * 1-5", "Hafta içi her gün 06:47"],
    ["0 9 * * mon,thu", "Her Pazartesi ve Perşembe 09:00"],
    ["*/5 9-17 * * 1-5", "Hafta içi her gün, 09:00–17:59 arası her 5 dakikada bir"],
    ["52 6 1 * *", "Her ayın 1. günü 06:52"],
    ["0 0 1,15 * *", "Her ayın 1 ve 15. günleri 00:00"],
    ["0 0 1 1 *", "Her yıl 1 Ocak 00:00"],
    ["0 0 1 1,7 *", "Ocak ve Temmuz aylarında ayın 1. günü 00:00"],
    ["0 0 13 * 5", "Her ayın 13. günü veya her Cuma 00:00"],
    ["@weekly", "Her Pazar 00:00"],
    ["@reboot", "Sunucu her açıldığında"],
  ])("%s", (raw, text) => {
    expect(describeSchedule(raw)).toEqual({ text, valid: true });
  });

  test.each(["", "* * *", "61 * * * *", "5-1 * * * *", "*/0 * * * *", "@bilinmeyen", "a b c d e"])(
    "geçersiz: %p",
    (raw) => expect(describeSchedule(raw).valid).toBe(false)
  );
});

describe("nextRuns", () => {
  const now = new Date("2026-12-24T10:07:30Z");
  const iso = (raw: string, offset: number, count = 1) =>
    nextRuns(raw, now, offset, count).map((d) => d.toISOString().slice(0, 16));

  test("sunucu saat dilimini kullanır", () => {
    expect(iso("0 3 * * *", 0)).toEqual(["2026-12-25T03:00"]);
    expect(iso("0 3 * * *", 180)).toEqual(["2026-12-25T00:00"]);
    expect(iso("0 14 * * *", 180)).toEqual(["2026-12-24T11:00"]);
    expect(iso("0 23 * * *", -300)).toEqual(["2026-12-25T04:00"]);
  });
  test("ardışık çalışmalar", () => {
    expect(iso("*/30 * * * *", 0, 3)).toEqual(["2026-12-24T10:30", "2026-12-24T11:00", "2026-12-24T11:30"]);
  });
  test("ayın günü ile haftanın günü VEYA ile birleşir", () => {
    // 25 Aralık 2026 Cuma
    expect(iso("0 0 13 * 5", 0, 4)).toEqual(["2026-12-25T00:00", "2027-01-01T00:00", "2027-01-08T00:00", "2027-01-13T00:00"]);
  });
  test("29 Şubat ve imkânsız tarih", () => {
    expect(iso("0 0 29 2 *", 0)).toEqual(["2028-02-29T00:00"]);
    expect(iso("0 0 31 2 *", 0)).toEqual([]);
    expect(iso("@reboot", 0)).toEqual([]);
  });
  test("biçimleme", () => {
    const [run] = nextRuns("0 3 * * *", now, 180, 1);
    expect(formatRunTime(run, now, 180)).toBe("yarın 03:00");
    expect(formatTimeUntil(run, now)).toBe("13 sa 53 dk sonra");
  });
});

describe("explainCommand", () => {
  test.each([
    ["/usr/bin/docker system prune -f >> /var/log/docker-prune.log 2>&1", "Kullanılmayan Docker verilerini temizler", "/var/log/docker-prune.log dosyasının sonuna eklenir"],
    ["test -x /usr/bin/certbot -a \\! -d /run/systemd/system && perl -e 'sleep int(rand(43200))' && certbot -q renew", "", ""],
    ["cd / && run-parts --report /etc/cron.hourly", "Saatlik bakım betiklerini çalıştırır (/etc/cron.hourly)", ""],
    ["test -x /usr/sbin/anacron || { cd / && run-parts --report /etc/cron.daily; }", "Günlük bakım betiklerini çalıştırır (/etc/cron.daily)", ""],
    ["command -v debian-sa1 > /dev/null && debian-sa1 1 1", "Sistem performans istatistiklerini kaydeder (sysstat)", "Kaydedilmez; e-posta kuruluysa cron çıktıyı e-postayla yollar"],
    ["[ -x /usr/lib/php/sessionclean ] && if [ ! -d /run/systemd/system ]; then /usr/lib/php/sessionclean; fi", "Süresi dolan PHP oturumlarını temizler", ""],
    ["find /var/backups -name '*.gz' -mtime +7 -delete", "/var/backups içindeki 7 günden eski dosyaları siler", ""],
    ["mysqldump -u root 'a;b' | gzip > /backup/db.sql.gz", "MySQL/MariaDB veritabanı yedeği alır", "/backup/db.sql.gz dosyasına yazılır, her çalışmada üzerine yazılır"],
    ["/usr/local/bin/backup.sh", "Yedekleme betiğini çalıştırır: backup.sh", ""],
    ["/usr/bin/python3 /opt/app/main.py --x", "Betiği çalıştırır: main.py", ""],
    ["curl -fsS 'https://ornek.com/ping?token=gizli' > /dev/null 2>&1", "ornek.com/ping adresini çağırır", "Kaydedilmez, atılır"],
    ["systemctl restart nginx.service", "nginx servisini yeniden başlatır", ""],
    ["htop", "htop komutunu çalıştırır", ""],
  ])("%s", (command, title, output) => {
    const info = explainCommand(command);
    if (title) expect(info.title).toBe(title);
    else expect(info.title).toBe("SSL sertifikalarını yeniler");
    if (output) expect(info.output).toBe(output);
  });

  test("sarmalayıcılar not olarak ayrılır", () => {
    const info = explainCommand(
      "cd /var/www/app && flock -n /tmp/a.lock timeout 10m sudo -u www-data php artisan schedule:run"
    );
    expect(info.title).toBe("Laravel zamanlanmış görevlerini tetikler");
    expect(info.notes).toEqual([
      "/var/www/app klasöründe çalışır",
      "Önceki çalışma bitmediyse bu tur atlanır",
      "En fazla 10 dakika sürebilir",
      "www-data kullanıcısı olarak çalışır",
    ]);
  });

  test("bash -c içi okunur", () => {
    expect(explainCommand('bash -c "cd /x && pg_dump db > /b.sql"')).toMatchObject({
      title: "PostgreSQL veritabanı yedeği alır",
      output: "/b.sql dosyasına yazılır, her çalışmada üzerine yazılır",
    });
  });
});
