/** Cron komutlarının ne yaptığını düz bir cümleyle özetler. */

import { tr } from "./tr";

export interface CommandExplanation {
  title: string;
  /** Sarmalayıcılardan (flock, timeout, cd ...) gelen ek bilgiler. */
  notes: string[];
  output: string;
}

interface Program {
  name: string;
  args: string[];
  /** Adı ve argümanları tek satır; kurallar bunun üzerinde çalışır. */
  text: string;
}

type Rule = [pattern: RegExp, title: (match: RegExpExecArray) => string];

/** Tırnak içini aynı uzunlukta doldurur; işleçler yalnızca tırnak dışında aranabilsin. */
function maskQuotes(command: string): string {
  let quote = "";
  let masked = "";
  for (let i = 0; i < command.length; i += 1) {
    const ch = command[i];
    if (ch === "\\" && quote !== "'" && i + 1 < command.length) {
      masked += "__";
      i += 1;
    } else if (quote) {
      if (ch === quote) quote = "";
      masked += "_";
    } else if (ch === "'" || ch === '"') {
      quote = ch;
      masked += "_";
    } else {
      masked += ch;
    }
  }
  return masked;
}

function splitSegments(command: string): string[] {
  const masked = maskQuotes(command);
  const operator = /&&|\|\||;|\||(?<![>&])&(?![>&\d])/g;
  const segments: string[] = [];
  let start = 0;
  for (const match of masked.matchAll(operator)) {
    segments.push(command.slice(start, match.index));
    start = match.index + match[0].length;
  }
  segments.push(command.slice(start));
  return segments.map((s) => s.trim()).filter(Boolean);
}

function tokenize(segment: string): string[] {
  const tokens = segment.match(/(?:\\.|"(?:\\.|[^"\\])*"|'[^']*'|[^\s"'\\])+/g) ?? [];
  return tokens.map((token) =>
    token.replace(/"((?:\\.|[^"\\])*)"|'([^']*)'/g, (_, d, s) => d ?? s ?? "")
  );
}

const baseName = (path: string) => path.replace(/\/+$/, "").split("/").pop() || path;

function stripRedirects(segment: string): string {
  const masked = maskQuotes(segment);
  let result = "";
  let start = 0;
  for (const match of masked.matchAll(/(?:\d|&)?>>?\s*(?:&\d|[^\s<>]+)/g)) {
    result += segment.slice(start, match.index);
    start = match.index + match[0].length;
  }
  return result + segment.slice(start);
}

/** Yalnızca hazırlık veya koşul olan, işin kendisi olmayan komutlar. */
const PREPARATION = new Set([
  "[", "[[", "test", "cd", "export", "set", "sleep", "true", ":", "fi", "done",
  "command", "which", "umask", "source", ".", "mkdir", "echo", "date",
]);
const SHELL_KEYWORDS = new Set(["if", "then", "else", "do", "{", "(", "!"]);

/** Seçeneğinin değeri ayrı kelime olarak yazılabilen sarmalayıcı seçenekleri. */
const WRAPPER_VALUE_OPTIONS: Record<string, RegExp> = {
  sudo: /^-[ugh]$/,
  nice: /^-n$/,
  ionice: /^-[cn]$/,
  timeout: /^-[ks]$/,
  flock: /^-[wE]$/,
  env: /^-u$/,
};

/** Sarmalayıcıları (sudo, flock, timeout ...) soyup asıl programı bulur. */
function unwrap(tokens: string[], notes: string[]): string[] {
  let rest = tokens;
  for (;;) {
    while (rest.length && (SHELL_KEYWORDS.has(rest[0]) || /^\w+=/.test(rest[0]))) {
      rest = rest.slice(1);
    }
    const name = baseName(rest[0] ?? "");
    if (!(name in WRAPPER_VALUE_OPTIONS) && name !== "nohup" && name !== "chronic") {
      return rest;
    }
    const options: string[] = [];
    let i = 1;
    while (i < rest.length && rest[i].startsWith("-")) {
      const takesValue = WRAPPER_VALUE_OPTIONS[name]?.test(rest[i]) ?? false;
      options.push(takesValue ? `${rest[i]} ${rest[i + 1] ?? ""}` : rest[i]);
      i += takesValue ? 2 : 1;
    }
    if (name === "sudo") {
      const user = options.find((o) => o.startsWith("-u "))?.slice(3);
      if (user) notes.push(tr("{0} kullanıcısı olarak çalışır", user));
    } else if (name === "flock") {
      notes.push(
        options.some((o) => /^-\w*n|--nonblock/.test(o))
          ? tr("Önceki çalışma bitmediyse bu tur atlanır")
          : tr("Önceki çalışma bitene kadar bekler")
      );
      i += 1;
    } else if (name === "timeout") {
      notes.push(tr("En fazla {0} sürebilir", formatDuration(rest[i] ?? "")));
      i += 1;
    } else if (name === "nice" || name === "ionice") {
      const note = tr("Sunucuyu yormamak için düşük öncelikle çalışır");
      if (!notes.includes(note)) notes.push(note);
    }
    rest = rest.slice(i);
    // flock kilit -c 'komut'
    if (name === "flock" && rest[0] === "-c") rest = ["sh", ...rest];
  }
}

function formatDuration(raw: string): string {
  const match = /^(\d+)([smhd]?)$/.exec(raw);
  if (!match) return raw;
  const [, amount, unit] = match;
  if (unit === "m") return tr("{0} dakika", amount);
  if (unit === "h") return tr("{0} saat", amount);
  if (unit === "d") return tr("{0} gün", amount);
  return tr("{0} saniye", amount);
}

function describePeriodScripts(period: string): string {
  const path = `/etc/cron.${period}`;
  if (period === "hourly") return tr("Saatlik bakım betiklerini çalıştırır ({0})", path);
  if (period === "daily") return tr("Günlük bakım betiklerini çalıştırır ({0})", path);
  if (period === "weekly") return tr("Haftalık bakım betiklerini çalıştırır ({0})", path);
  return tr("Aylık bakım betiklerini çalıştırır ({0})", path);
}

function describeService(name: string, action: string): string {
  if (action === "restart") return tr("{0} servisini yeniden başlatır", name);
  if (action === "reload") return tr("{0} servisinin ayarlarını yeniden yükler", name);
  if (action === "start") return tr("{0} servisini başlatır", name);
  return tr("{0} servisini durdurur", name);
}

function describeContainer(name: string, action: string): string {
  if (action === "restart") return tr("{0} konteynerini yeniden başlatır", name);
  if (action === "start") return tr("{0} konteynerini başlatır", name);
  return tr("{0} konteynerini durdurur", name);
}

const RULES: readonly Rule[] = [
  [/^certbot\b.*\brenew\b|^acme\.sh\b.*--cron|^lego\b.*\brenew\b/, () => tr("SSL sertifikalarını yeniler")],
  [/^docker (system|image|container|volume|network|builder) prune/, () => tr("Kullanılmayan Docker verilerini temizler")],
  [/^docker(?: |-)compose\b.*\b(pull|up|restart|down)\b/, (m) => {
    if (m[1] === "pull") return tr("Docker Compose imajlarını günceller");
    if (m[1] === "up") return tr("Docker Compose servislerini ayağa kaldırır");
    if (m[1] === "down") return tr("Docker Compose servislerini kapatır");
    return tr("Docker Compose servislerini yeniden başlatır");
  }],
  [/^docker (restart|start|stop) (?:-\S+ )*(\S+)/, (m) => describeContainer(m[2], m[1])],
  [/^docker exec (?:-\S+ )*(\S+) (.+)$/, (m) => tr("{0} konteynerinde {1} komutunu çalıştırır", m[1], m[2].split(" ").slice(0, 3).join(" "))],
  [/^(mysqldump|mariadb-dump|mydumper)\b/, () => tr("MySQL/MariaDB veritabanı yedeği alır")],
  [/^(pg_dump|pg_dumpall|pg_basebackup)\b/, () => tr("PostgreSQL veritabanı yedeği alır")],
  [/^mongodump\b/, () => tr("MongoDB veritabanı yedeği alır")],
  [/^vacuumdb\b/, () => tr("PostgreSQL veritabanı bakımı yapar")],
  [/^(restic|borg|borgmatic|duplicity)\b/, (m) => tr("{0} ile yedekleme işlemi yapar", m[1])],
  [/^rclone (copy|sync|move) /, () => tr("Dosyaları bulut depolamayla eşitler (rclone)")],
  [/^(rsync|scp)\b/, (m) => tr("Dosyaları başka bir konuma kopyalar ({0})", m[1])],
  [/^tar -?\w*c/, () => tr("Dosyaları arşivler (tar)")],
  [/^(apt|apt-get)\b.*\b(upgrade|dist-upgrade|full-upgrade)\b/, () => tr("Sistem paketlerini yükseltir")],
  [/^(apt|apt-get)\b.*\bupdate\b/, () => tr("Paket listesini günceller")],
  [/^(apt|apt-get)\b.*\b(autoremove|clean|autoclean)\b/, () => tr("Gereksiz paketleri temizler")],
  [/^unattended-upgrades?\b/, () => tr("Güvenlik güncellemelerini kurar")],
  [/^find (\S+).*(?:-delete\b|-exec rm\b)/, (m) => {
    const days = /-mtime \+(\d+)/.exec(m[0]);
    return days
      ? tr("{0} içindeki {1} günden eski dosyaları siler", m[1], days[1])
      : tr("{0} içindeki eşleşen dosyaları siler", m[1]);
  }],
  [/^rm (?:-\S+ )*(\S+)/, (m) => tr("{0} yolunu siler", m[1])],
  [/^php\S* .*\bartisan schedule:run\b/, () => tr("Laravel zamanlanmış görevlerini tetikler")],
  [/^php\S* .*\bartisan (\S+)/, (m) => tr("Laravel {0} komutunu çalıştırır", m[1])],
  [/^wp\b.*\bcron event run\b|\bwp-cron\.php\b/, () => tr("WordPress zamanlanmış görevlerini tetikler")],
  [/^php\S* .*\/(?:nextcloud|owncloud)\S*\/cron\.php/, () => tr("Nextcloud arka plan görevlerini çalıştırır")],
  [/^(?:curl|wget)\b.*?(https?:\/\/[^\s?]+)/, (m) => tr("{0} adresini çağırır", m[1].replace(/^https?:\/\//, ""))],
  [/^systemctl (?:-\S+ )*(restart|reload|start|stop) (\S+)/, (m) => describeService(m[2].replace(/\.service$/, ""), m[1])],
  [/^(?:service|invoke-rc\.d) anacron start/, () => tr("Sunucu kapalıyken kaçan bakım görevlerini tamamlar")],
  [/^(?:service|invoke-rc\.d) (\S+) (restart|reload|start|stop)/, (m) => describeService(m[1], m[2])],
  [/^(reboot|shutdown\b.*-r)/, () => tr("Sunucuyu yeniden başlatır")],
  [/^(shutdown|poweroff|halt)\b/, () => tr("Sunucuyu kapatır")],
  [/^run-parts\b.*\/etc\/cron\.(hourly|daily|weekly|monthly)/, (m) => describePeriodScripts(m[1])],
  [/^run-parts\b.*?(\/\S+)/, (m) => tr("{0} klasöründeki betikleri çalıştırır", m[1])],
  [/^anacron\b/, () => tr("Sunucu kapalıyken kaçan bakım görevlerini tamamlar")],
  [/^logrotate\b/, () => tr("Log dosyalarını döndürür ve sıkıştırır")],
  [/^journalctl\b.*--vacuum/, () => tr("Eski sistem loglarını temizler")],
  [/^(debian-)?sa[12]\b/, () => tr("Sistem performans istatistiklerini kaydeder (sysstat)")],
  [/^sessionclean\b/, () => tr("Süresi dolan PHP oturumlarını temizler")],
  [/^e2scrub/, () => tr("Dosya sistemini hatalara karşı denetler")],
  [/^fstrim\b/, () => tr("SSD'nin boş alanlarını temizler (trim)")],
  [/^checkarray\b/, () => tr("RAID disklerini denetler")],
  [/^(ntpdate|chronyd|sntp)\b/, () => tr("Sunucu saatini eşitler")],
  [/^git\b.*\bpull\b/, () => tr("Koddaki son değişiklikleri çeker (git pull)")],
  [/^\/www\/server\/cron\//, () => tr("aaPanel üzerinden tanımlanmış görevi çalıştırır")],
];

const SCRIPT_HINTS: readonly [RegExp, (file: string) => string][] = [
  [/backup|yedek|dump/i, (f) => tr("Yedekleme betiğini çalıştırır: {0}", f)],
  [/clean|temizl|prune|purge/i, (f) => tr("Temizlik betiğini çalıştırır: {0}", f)],
  [/renew|ssl|cert/i, (f) => tr("Sertifika betiğini çalıştırır: {0}", f)],
  [/health|check|monitor|watch|ping|kontrol/i, (f) => tr("Kontrol betiğini çalıştırır: {0}", f)],
  [/sync|esitle/i, (f) => tr("Eşitleme betiğini çalıştırır: {0}", f)],
  [/report|rapor/i, (f) => tr("Rapor betiğini çalıştırır: {0}", f)],
];

const INTERPRETERS = /^(php[\d.]*|python[\d.]*|node|bun|deno|bash|sh|dash|zsh|perl|ruby)$/;

function describeProgram(program: Program): string {
  for (const [pattern, title] of RULES) {
    const match = pattern.exec(program.text);
    if (match) return title(match);
  }
  const script = INTERPRETERS.test(program.name)
    ? program.args.find((arg) => !arg.startsWith("-"))
    : undefined;
  const file = baseName(script ?? program.name);
  if (script || /\.\w{1,4}$/.test(file)) {
    const hint = SCRIPT_HINTS.find(([pattern]) => pattern.test(file));
    return hint ? hint[1](file) : tr("Betiği çalıştırır: {0}", file);
  }
  return tr("{0} komutunu çalıştırır", file);
}

/** Çıktı yönlendirilmemişse null döner. */
function describeRedirect(segments: readonly string[]): string | null {
  let target: { path: string; append: boolean } | null = null;
  for (const segment of segments) {
    const masked = maskQuotes(segment);
    for (const match of masked.matchAll(/(\d|&)?(>>?)\s*(&\d|[^\s<>]+)/g)) {
      const isStdout = match[1] === undefined || match[1] === "1" || match[1] === "&";
      if (!isStdout || match[3].startsWith("&")) continue;
      const end = match.index + match[0].length;
      target = {
        path: tokenize(segment.slice(end - match[3].length, end)).join(""),
        append: match[2] === ">>",
      };
    }
  }
  if (!target) return null;
  if (target.path === "/dev/null") return tr("Kaydedilmez, atılır");
  return target.append
    ? tr("{0} dosyasının sonuna eklenir", target.path)
    : tr("{0} dosyasına yazılır, her çalışmada üzerine yazılır", target.path);
}

const describeOutput = (segments: readonly string[]) =>
  describeRedirect(segments) ??
  tr("Kaydedilmez; e-posta kuruluysa cron çıktıyı e-postayla yollar");

export function explainCommand(command: string): CommandExplanation {
  const segments = splitSegments(command);
  const notes: string[] = [];
  let fallback: Program | null = null;

  for (let i = 0; i < segments.length; i += 1) {
    const wrapperNotes: string[] = [];
    const tokens = unwrap(tokenize(stripRedirects(segments[i])), wrapperNotes);
    if (tokens.length === 0) continue;
    const [path, ...args] = tokens;
    const name = baseName(path);
    const program: Program = {
      name,
      args,
      // aaPanel betikleri adıyla değil yoluyla tanınır.
      text: [path.startsWith("/www/server/cron/") ? path : name, ...args].join(" "),
    };

    if (name === "cd" && args[0] && args[0] !== "/") {
      notes.push(tr("{0} klasöründe çalışır", args[0]));
    }
    if (PREPARATION.has(name) || /^perl -e sleep/.test(program.text)) {
      fallback ??= program;
      continue;
    }

    notes.push(...wrapperNotes);
    const inlineIndex = args.indexOf("-c");
    if (/^(ba|da|z)?sh$/.test(name) && inlineIndex >= 0 && args[inlineIndex + 1]) {
      const inner = explainCommand(args[inlineIndex + 1]);
      return {
        title: inner.title,
        notes: [...notes, ...inner.notes],
        output: describeRedirect(segments.slice(i)) ?? inner.output,
      };
    }
    return {
      title: describeProgram(program),
      notes,
      output: describeOutput(segments.slice(i)),
    };
  }

  return {
    title: fallback ? describeProgram(fallback) : tr("Komutu çalıştırır"),
    notes,
    output: describeOutput(segments),
  };
}
