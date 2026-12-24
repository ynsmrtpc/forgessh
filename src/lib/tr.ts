import { EN } from "./locales/en";
import { EN_BACKEND } from "./locales/enBackend";
import type { Locale } from "./types";

let currentLocale: Locale = "tr";

export function setCurrentLocale(locale: Locale): void {
  currentLocale = locale;
}

export function getCurrentLocale(): Locale {
  return currentLocale;
}

/** Tarih ve sayı biçimleri için BCP 47 etiketi. */
export function localeTag(): string {
  return currentLocale === "tr" ? "tr-TR" : "en-GB";
}

type Arg = string | number | null | undefined;

function fill(template: string, args: readonly Arg[]): string {
  return template.replace(
    /\{(\d+)(?:\|([^|}]*)\|([^}]*))?\}/g,
    (_, index, one?: string, many?: string) => {
      const value = args[Number(index)];
      if (one !== undefined) return Number(value) === 1 ? one : (many ?? "");
      return String(value ?? "");
    }
  );
}

/**
 * Kaynak metin Türkçedir ve sözlükte anahtar olarak kullanılır: `tr("{0} öğe", count)`.
 * Çevirisi olmayan metin Türkçe görünür; tests/i18n.test.ts eksik çevirileri yakalar.
 */
export function tr(source: string, ...args: Arg[]): string {
  return fill(currentLocale === "en" ? (EN[source] ?? source) : source, args);
}

interface BackendRule {
  pattern: RegExp;
  english: string;
}

let backendRules: BackendRule[] | null = null;

function getBackendRules(): BackendRule[] {
  backendRules ??= Object.entries(EN_BACKEND)
    // En çok sabit metin içeren kalıp önce denenir; genel kalıplar özel olanı gölgelemesin.
    .sort(
      ([a], [b]) =>
        b.replace(/\{\d+\}/g, "").length - a.replace(/\{\d+\}/g, "").length
    )
    .map(([source, english]) => ({
      pattern: new RegExp(
        `^${source
          .split(/\{\d+\}/)
          .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
          .join("([\\s\\S]*?)")}$`
      ),
      english,
    }));
  return backendRules;
}

/** Rust tarafının Türkçe iletilerini çevirir; iç içe geçmiş iletiler de çözülür. */
export function trBackend(message: string): string {
  if (currentLocale !== "en" || !message) return message;
  const exact = EN_BACKEND[message] ?? EN[message];
  if (exact) return exact;
  for (const { pattern, english } of getBackendRules()) {
    const match = pattern.exec(message);
    if (match) {
      return fill(english, match.slice(1).map((part) => trBackend(part)));
    }
  }
  return message;
}
