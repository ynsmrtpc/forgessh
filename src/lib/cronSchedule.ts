/** Cron zamanlama ifadelerini kullanıcının dilinde açıklar ve sonraki çalışma zamanlarını hesaplar. */

import { getCurrentLocale } from "./tr";
import type { Locale } from "./types";

interface Phrases {
  months: readonly string[];
  weekdays: readonly string[];
  and: string;
  /** Ayın günü ve haftanın günü birlikte kısıtlıysa: biri yeter / ikisi de gerekir. */
  either: string;
  both: string;
  empty: string;
  invalid: string;
  reboot: string;
  everyMinute: string;
  everyMinutes: (n: string | number) => string;
  hourly: string;
  minuteOfHour: (minutes: string) => string;
  everyHours: (n: number) => string;
  between: (from: string, to: string, rest: string) => string;
  withinHours: (hours: string, rest: string) => string;
  workdays: string;
  weekend: string;
  everyWeekday: (days: string) => string;
  yearly: (day: number, month: string) => string;
  everyDays: (n: string) => string;
  monthDays: (days: string, plural: boolean, everyMonth: boolean) => string;
  inMonths: (months: string, plural: boolean, days: string) => string;
  atTime: (days: string, time: string) => string;
  fieldLabels: readonly [string, string, string, string, string];
  fieldAny: readonly [string, string, string, string, string];
  today: (time: string) => string;
  tomorrow: (time: string) => string;
  onDate: (weekday: string, day: number, month: string, year: string, time: string) => string;
  withinMinute: string;
  inMinutes: (n: number) => string;
  inHours: (hours: number, minutes: number) => string;
  inDays: (n: number) => string;
}

const PHRASES: Record<Locale, Phrases> = {
  tr: {
    months: [
      "Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran",
      "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık",
    ],
    weekdays: ["Pazar", "Pazartesi", "Salı", "Çarşamba", "Perşembe", "Cuma", "Cumartesi"],
    and: " ve ",
    either: " veya ",
    both: " ve aynı zamanda ",
    empty: "Zamanlama ifadesi girin",
    invalid:
      "Geçersiz ifade (dakika, saat, gün, ay ve haftanın günü ya da @daily gibi bir kısaltma beklenir)",
    reboot: "Sunucu her açıldığında",
    everyMinute: "her dakika",
    everyMinutes: (n) => `her ${n} dakikada bir`,
    hourly: "her saat başı",
    minuteOfHour: (minutes) => `her saatin ${minutes}. dakikasında`,
    everyHours: (n) => `her ${n} saatte bir`,
    between: (from, to, rest) => `${from}–${to} arası ${rest}`,
    withinHours: (hours, rest) => `saat ${hours} içinde ${rest}`,
    workdays: "hafta içi her gün",
    weekend: "hafta sonu",
    everyWeekday: (days) => `her ${days}`,
    yearly: (day, month) => `her yıl ${day} ${month}`,
    everyDays: (n) => `ayın 1'inden başlayarak ${n} günde bir`,
    monthDays: (days, plural, everyMonth) =>
      `${everyMonth ? "her ayın" : "ayın"} ${days}. ${plural ? "günleri" : "günü"}`,
    inMonths: (months, plural, days) =>
      `${months} ${plural ? "aylarında" : "ayında"} ${days || "her gün"}`,
    atTime: (days, time) => `${days || "her gün"} ${time}`,
    fieldLabels: ["Dakika", "Saat", "Ayın günü", "Ay", "Haftanın günü"],
    fieldAny: ["her dakika", "her saat", "her gün", "her ay", "her gün"],
    today: (time) => `bugün ${time}`,
    tomorrow: (time) => `yarın ${time}`,
    onDate: (weekday, day, month, year, time) =>
      `${weekday} ${day} ${month}${year && ` ${year}`} ${time}`,
    withinMinute: "1 dk içinde",
    inMinutes: (n) => `${n} dk sonra`,
    inHours: (h, m) => (m ? `${h} sa ${m} dk sonra` : `${h} sa sonra`),
    inDays: (n) => `${n} gün sonra`,
  },
  en: {
    months: [
      "January", "February", "March", "April", "May", "June",
      "July", "August", "September", "October", "November", "December",
    ],
    weekdays: ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"],
    and: " and ",
    either: " or ",
    both: " and also ",
    empty: "Enter a schedule",
    invalid:
      "Invalid schedule (expected minute, hour, day, month and weekday, or a shortcut such as @daily)",
    reboot: "Whenever the server boots",
    everyMinute: "every minute",
    everyMinutes: (n) => `every ${n} minutes`,
    hourly: "every hour on the hour",
    minuteOfHour: (minutes) => `at minute ${minutes} of every hour`,
    everyHours: (n) => `every ${n} hours`,
    between: (from, to, rest) => `${rest} between ${from} and ${to}`,
    withinHours: (hours, rest) => `${rest} during hours ${hours}`,
    workdays: "every weekday (Mon–Fri)",
    weekend: "on weekends",
    everyWeekday: (days) => `every ${days}`,
    yearly: (day, month) => `every year on ${month} ${day}`,
    everyDays: (n) => `every ${n} days starting from day 1 of the month`,
    monthDays: (days, plural, everyMonth) =>
      `on ${plural ? "days" : "day"} ${days} of ${everyMonth ? "every" : "the"} month`,
    inMonths: (months, _plural, days) => `in ${months}, ${days || "every day"}`,
    atTime: (days, time) => `${days || "every day"} at ${time}`,
    fieldLabels: ["Minute", "Hour", "Day of month", "Month", "Weekday"],
    fieldAny: ["every minute", "every hour", "every day", "every month", "every day"],
    today: (time) => `today ${time}`,
    tomorrow: (time) => `tomorrow ${time}`,
    onDate: (weekday, day, month, year, time) =>
      `${weekday} ${day} ${month}${year && ` ${year}`} ${time}`,
    withinMinute: "within a minute",
    inMinutes: (n) => `in ${n} min`,
    inHours: (h, m) => (m ? `in ${h} h ${m} min` : `in ${h} h`),
    inDays: (n) => `in ${n} day${n === 1 ? "" : "s"}`,
  },
};

const phrases = () => PHRASES[getCurrentLocale()];

const MONTH_KEYS = [
  "jan", "feb", "mar", "apr", "may", "jun",
  "jul", "aug", "sep", "oct", "nov", "dec",
];
const WEEKDAY_KEYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];

const SPECIAL_SCHEDULES: Record<string, string> = {
  "@yearly": "0 0 1 1 *",
  "@annually": "0 0 1 1 *",
  "@monthly": "0 0 1 * *",
  "@weekly": "0 0 * * 0",
  "@daily": "0 0 * * *",
  "@midnight": "0 0 * * *",
  "@hourly": "0 * * * *",
};

interface CronField {
  raw: string;
  /** "*" ile başlayan alan; cron gün/hafta günü birleşiminde bunu "kısıtsız" sayar. */
  star: boolean;
  values: number[];
}

interface CronFields {
  minute: CronField;
  hour: CronField;
  dom: CronField;
  month: CronField;
  dow: CronField;
}

export type ParsedSchedule =
  | { kind: "reboot" }
  | { kind: "fields"; fields: CronFields };

function parseField(
  raw: string,
  min: number,
  max: number,
  names: readonly string[] = [],
  nameBase = 0
): CronField | null {
  const toNumber = (token: string): number | null => {
    const named = names.indexOf(token.toLowerCase());
    if (named >= 0) return named + nameBase;
    if (!/^\d+$/.test(token)) return null;
    const value = Number(token);
    return value >= min && value <= max ? value : null;
  };

  const values = new Set<number>();
  for (const part of raw.split(",")) {
    const [range, stepText, extra] = part.split("/");
    if (extra !== undefined) return null;
    let step = 1;
    if (stepText !== undefined) {
      if (!/^\d+$/.test(stepText) || Number(stepText) === 0) return null;
      step = Number(stepText);
    }
    let from: number | null;
    let to: number | null;
    if (range === "*") {
      from = min;
      to = max;
    } else if (range.includes("-")) {
      const [a, b, more] = range.split("-");
      if (more !== undefined) return null;
      from = toNumber(a);
      to = toNumber(b);
    } else {
      from = toNumber(range);
      to = stepText === undefined ? from : max;
    }
    if (from === null || to === null || from > to) return null;
    for (let v = from; v <= to; v += step) values.add(v);
  }
  return {
    raw,
    star: raw.startsWith("*"),
    values: [...values].sort((a, b) => a - b),
  };
}

export function parseSchedule(raw: string): ParsedSchedule | null {
  const trimmed = raw.trim();
  if (trimmed === "@reboot") return { kind: "reboot" };
  const parts = (SPECIAL_SCHEDULES[trimmed] ?? trimmed).split(/\s+/);
  if (parts.length !== 5) return null;

  const minute = parseField(parts[0], 0, 59);
  const hour = parseField(parts[1], 0, 23);
  const dom = parseField(parts[2], 1, 31);
  const month = parseField(parts[3], 1, 12, MONTH_KEYS, 1);
  const dow = parseField(parts[4], 0, 7, WEEKDAY_KEYS);
  if (!minute || !hour || !dom || !month || !dow) return null;
  // Cron'da hem 0 hem 7 Pazar'dır.
  dow.values = [...new Set(dow.values.map((v) => v % 7))].sort((a, b) => a - b);
  return { kind: "fields", fields: { minute, hour, dom, month, dow } };
}

const pad = (value: number) => String(value).padStart(2, "0");

function joinList(items: readonly string[]): string {
  if (items.length <= 1) return items[0] ?? "";
  return `${items.slice(0, -1).join(", ")}${phrases().and}${items[items.length - 1]}`;
}

function isContiguous(values: readonly number[]): boolean {
  return values.every((v, i) => i === 0 || v === values[i - 1] + 1);
}

/** Değerler döngü boyunca eşit aralıklıysa aralığı döner (ör. 0,15,30,45 → 15). */
function evenStep(values: readonly number[], cycle: number): number | null {
  if (values.length < 2) return null;
  const step = values[1] - values[0];
  const even = values.every((v, i) => i === 0 || v - values[i - 1] === step);
  return even && values[0] + cycle - values[values.length - 1] === step
    ? step
    : null;
}

function numberList(values: readonly number[]): string {
  if (values.length > 2 && isContiguous(values)) {
    return `${values[0]}–${values[values.length - 1]}`;
  }
  return joinList(values.map(String));
}

function describeMinutes(minute: CronField): string {
  const p = phrases();
  const { values } = minute;
  if (values.length === 60) return p.everyMinute;
  const step = evenStep(values, 60);
  if (step !== null) return p.everyMinutes(step);
  if (/^\*\/\d+$/.test(minute.raw) && values.length > 1) {
    return p.everyMinutes(minute.raw.slice(2));
  }
  if (values.length === 1 && values[0] === 0) return p.hourly;
  return p.minuteOfHour(numberList(values));
}

interface TimePhrase {
  text: string;
  /** Belirli saatler mi ("03:00"), yoksa gün boyu tekrar mı ("her 5 dakikada bir")? */
  fixed: boolean;
}

function describeTime(minute: CronField, hour: CronField): TimePhrase {
  const p = phrases();
  const allHours = hour.values.length === 24;
  if (allHours) return { text: describeMinutes(minute), fixed: false };

  if (minute.values.length === 1) {
    const step = evenStep(hour.values, 24);
    const times = hour.values.map((h) => `${pad(h)}:${pad(minute.values[0])}`);
    if (step !== null && hour.values.length > 2) {
      const suffix = times.length <= 6 ? ` (${times.join(", ")})` : "";
      return { text: `${p.everyHours(step)}${suffix}`, fixed: false };
    }
    if (hour.values.length > 3 && isContiguous(hour.values)) {
      return {
        text: p.between(times[0], times[times.length - 1], describeMinutes(minute)),
        fixed: false,
      };
    }
    return { text: joinList(times), fixed: true };
  }

  if (minute.values.length * hour.values.length <= 4) {
    const times = hour.values.flatMap((h) =>
      minute.values.map((m) => `${pad(h)}:${pad(m)}`)
    );
    return { text: joinList(times), fixed: true };
  }

  const rest = describeMinutes(minute);
  const { values } = hour;
  return {
    text: isContiguous(values)
      ? p.between(`${pad(values[0])}:00`, `${pad(values[values.length - 1])}:59`, rest)
      : p.withinHours(joinList(values.map(pad)), rest),
    fixed: false,
  };
}

function describeWeekdays(dow: CronField): string {
  const key = dow.values.join(",");
  if (key === "1,2,3,4,5") return phrases().workdays;
  if (key === "0,6") return phrases().weekend;
  const mondayFirst = [...dow.values].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7));
  return phrases().everyWeekday(joinList(mondayFirst.map((d) => phrases().weekdays[d])));
}

/** Gün kısıtı yoksa boş döner. */
function describeDays({ dom, month, dow }: CronFields): string {
  const p = phrases();
  const everyDom = dom.values.length === 31;
  const everyMonth = month.values.length === 12;
  const everyDow = dow.values.length === 7;
  const months = joinList(month.values.map((m) => p.months[m - 1]));

  if (!everyDom && !everyMonth && everyDow) {
    if (dom.values.length === 1 && month.values.length === 1) {
      return p.yearly(dom.values[0], months);
    }
  }

  const parts: string[] = [];
  if (!everyDom) {
    const everyN = /^\*\/(\d+)$/.exec(dom.raw);
    parts.push(
      everyN
        ? p.everyDays(everyN[1])
        : p.monthDays(numberList(dom.values), dom.values.length > 1, everyMonth)
    );
  }
  if (!everyDow) parts.push(describeWeekdays(dow));
  // Cron: iki alan da kısıtlıysa biri tutunca çalışır; "*" ile başlayan varsa ikisi birden aranır.
  const days = parts.join(dom.star || dow.star ? p.both : p.either);
  if (everyMonth) return days;
  return p.inMonths(months, month.values.length > 1, days);
}

function capitalize(text: string): string {
  return text.charAt(0).toLocaleUpperCase(getCurrentLocale()) + text.slice(1);
}

export function describeSchedule(raw: string): { text: string; valid: boolean } {
  const p = phrases();
  if (!raw.trim()) return { text: p.empty, valid: false };
  const parsed = parseSchedule(raw);
  if (!parsed) return { text: p.invalid, valid: false };
  if (parsed.kind === "reboot") {
    return { text: p.reboot, valid: true };
  }
  const { fields } = parsed;
  const time = describeTime(fields.minute, fields.hour);
  const days = describeDays(fields);
  if (time.fixed) {
    return { text: capitalize(p.atTime(days, time.text)), valid: true };
  }
  return { text: capitalize(days ? `${days}, ${time.text}` : time.text), valid: true };
}

export interface FieldExplanation {
  label: string;
  raw: string;
  meaning: string;
}

/** İfadenin beş alanını tek tek açıklar; @reboot için boş döner. */
export function explainFields(raw: string): FieldExplanation[] {
  const parsed = parseSchedule(raw);
  if (!parsed || parsed.kind === "reboot") return [];
  const { minute, hour, dom, month, dow } = parsed.fields;
  const { fieldLabels, fieldAny, months, weekdays } = phrases();
  const rows: [field: CronField, full: number, some: string][] = [
    [minute, 60, numberList(minute.values)],
    [hour, 24, numberList(hour.values)],
    [dom, 31, numberList(dom.values)],
    [month, 12, joinList(month.values.map((m) => months[m - 1]))],
    [dow, 7, joinList(dow.values.map((d) => weekdays[d]))],
  ];
  return rows.map(([field, full, some], i) => ({
    label: fieldLabels[i],
    raw: field.raw,
    meaning: field.values.length === full ? fieldAny[i] : some,
  }));
}

const MINUTE_MS = 60_000;
const DAY_MS = 86_400_000;
/** 29 Şubat gibi ender tarihler en geç 8 yılda bir gelir. */
const MAX_SEARCH_DAYS = 366 * 8;

/** `from` anından sonraki çalışma anlarını, sunucunun saat dilimine göre hesaplar. */
export function nextRuns(
  raw: string,
  from: Date,
  utcOffsetMinutes: number,
  count: number
): Date[] {
  const parsed = parseSchedule(raw);
  if (!parsed || parsed.kind === "reboot") return [];
  const { minute, hour, dom, month, dow } = parsed.fields;
  const domSet = new Set(dom.values);
  const monthSet = new Set(month.values);
  const dowSet = new Set(dow.values);

  // Sunucu duvar saati UTC alanlarında taşınır; tarayıcının saat dilimi hesaba karışmaz.
  const offsetMs = utcOffsetMinutes * MINUTE_MS;
  const wallNow = from.getTime() + offsetMs;
  const firstDay = Math.floor(wallNow / DAY_MS) * DAY_MS;
  const runs: Date[] = [];

  for (let i = 0; i < MAX_SEARCH_DAYS && runs.length < count; i += 1) {
    const dayStart = firstDay + i * DAY_MS;
    const day = new Date(dayStart);
    if (!monthSet.has(day.getUTCMonth() + 1)) continue;
    const domOk = domSet.has(day.getUTCDate());
    const dowOk = dowSet.has(day.getUTCDay());
    if (dom.star || dow.star ? !(domOk && dowOk) : !(domOk || dowOk)) continue;
    for (const h of hour.values) {
      for (const m of minute.values) {
        const wall = dayStart + (h * 60 + m) * MINUTE_MS;
        if (wall > wallNow && runs.length < count) {
          runs.push(new Date(wall - offsetMs));
        }
      }
    }
  }
  return runs;
}

/** Örn. "bugün 14:05", "yarın 03:00", "Pazar 28 Aralık 04:00" (sunucu saatiyle). */
export function formatRunTime(
  run: Date,
  now: Date,
  utcOffsetMinutes: number
): string {
  const p = phrases();
  const wall = new Date(run.getTime() + utcOffsetMinutes * MINUTE_MS);
  const wallNow = now.getTime() + utcOffsetMinutes * MINUTE_MS;
  const time = `${pad(wall.getUTCHours())}:${pad(wall.getUTCMinutes())}`;
  const dayDiff = Math.floor(wall.getTime() / DAY_MS) - Math.floor(wallNow / DAY_MS);
  if (dayDiff === 0) return p.today(time);
  if (dayDiff === 1) return p.tomorrow(time);
  const year =
    wall.getUTCFullYear() === new Date(wallNow).getUTCFullYear()
      ? ""
      : String(wall.getUTCFullYear());
  return p.onDate(
    p.weekdays[wall.getUTCDay()],
    wall.getUTCDate(),
    p.months[wall.getUTCMonth()],
    year,
    time
  );
}

export function formatTimeUntil(run: Date, now: Date): string {
  const p = phrases();
  const minutes = Math.ceil((run.getTime() - now.getTime()) / MINUTE_MS);
  if (minutes <= 1) return p.withinMinute;
  if (minutes < 60) return p.inMinutes(minutes);
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return p.inHours(hours, minutes % 60);
  return p.inDays(Math.round(hours / 24));
}

export function formatUtcOffset(minutes: number): string {
  const abs = Math.abs(minutes);
  return `UTC${minutes < 0 ? "-" : "+"}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`;
}
