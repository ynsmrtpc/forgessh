import type { Locale } from "./types";

// Ayrı dosyada durur: store açılışta bunları çağırır, i18n.ts ise store'u içe aktarır. Aynı
// dosyada olsalardı kayıtlı dil, anahtarı henüz tanımlanmadığı için okunamazdı.
const LOCALE_STORAGE_KEY = "forgessh.locale";

/**
 * Resolves the initial UI locale from persisted preference or system language.
 * Defaults to Turkish when the primary system language starts with "tr", otherwise English.
 */
export function detectSystemLocale(): Locale {
  try {
    if (typeof localStorage !== "undefined") {
      const stored = localStorage.getItem(LOCALE_STORAGE_KEY);
      if (stored === "tr" || stored === "en") {
        return stored;
      }
    }
  } catch {
    // Ignore storage access errors in restricted contexts.
  }

  if (typeof navigator !== "undefined") {
    const candidates = [
      ...(Array.isArray(navigator.languages) ? navigator.languages : []),
      navigator.language,
    ].filter((lang): lang is string => Boolean(lang));

    const primary = candidates[0] ?? "";
    if (primary.toLowerCase().startsWith("tr")) {
      return "tr";
    }
  }

  return "en";
}

/**
 * Applies the active locale to `<html lang>` and persists it in localStorage.
 */
export function applyLocaleAttribute(locale: Locale): void {
  if (typeof document !== "undefined") {
    document.documentElement.lang = locale;
  }
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(LOCALE_STORAGE_KEY, locale);
    }
  } catch {
    // Ignore storage access errors in restricted contexts.
  }
}
