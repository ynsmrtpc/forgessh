import { useCallback } from "react";
import { useAppStore } from "../store/useAppStore";
import type { Locale, PageId } from "./types";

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

export const NAV_LABELS: Record<
  Locale,
  Record<PageId, { label: string; shortTitle: string }>
> = {
  tr: {
    overview: { label: "Genel Bakış", shortTitle: "Genel Bakış & Envanter" },
    catalog: { label: "Paket Kataloğu", shortTitle: "Paket Kataloğu" },
    profiles: { label: "Yığın Profilleri", shortTitle: "Yığın Profilleri" },
    queue: { label: "Kurulum Kuyruğu", shortTitle: "Kurulum Kuyruğu" },
    terminal: { label: "Canlı Terminal", shortTitle: "Canlı Terminal & Hata Doktoru" },
    vault: { label: "Kasa & Zırhlama", shortTitle: "Sunucu Kasası & İlk Gün Zırhlama" },
    docker: { label: "Docker Yönetimi", shortTitle: "Docker Konteyner & İmaj Yönetimi" },
    webstack: { label: "Web & Veritabanı", shortTitle: "Web, Veritabanı & SSL Yönetimi" },
    cron: { label: "Cron & Zamanlayıcı", shortTitle: "Cron Görevleri & Zamanlayıcı" },
    systemd: { label: "Systemd Servisler", shortTitle: "Systemd Servis & Journald Logları" },
    files: { label: "Dosya & Konfigürasyon", shortTitle: "Uzak Dosya & Konfigürasyon Editörü" },
    settings: { label: "Ayarlar", shortTitle: "Uygulama Ayarları & Güncelleme" },
  },
  en: {
    overview: { label: "Overview", shortTitle: "Overview & Inventory" },
    catalog: { label: "Package Catalog", shortTitle: "Package Catalog" },
    profiles: { label: "Stack Profiles", shortTitle: "Stack Profiles" },
    queue: { label: "Install Queue", shortTitle: "Install Queue" },
    terminal: { label: "Live Terminal", shortTitle: "Live Terminal & AI Doctor" },
    vault: { label: "Vault & Hardening", shortTitle: "Server Vault & First-Day Hardening" },
    docker: { label: "Docker Manager", shortTitle: "Docker Containers & Images" },
    webstack: { label: "Web & Databases", shortTitle: "Web, Databases & SSL Management" },
    cron: { label: "Cron & Scheduler", shortTitle: "Cron Jobs & Scheduler" },
    systemd: { label: "Systemd Services", shortTitle: "Systemd Services & Journald Logs" },
    files: { label: "Files & Config", shortTitle: "Remote File & Config Editor" },
    settings: { label: "Settings", shortTitle: "Application Settings & Updates" },
  },
};

export const TERMUX_NAV_OVERRIDES: Record<
  Locale,
  Partial<Record<PageId, { label: string; shortTitle: string }>>
> = {
  tr: {
    vault: { label: "Kasa & Cihaz", shortTitle: "Sunucu Kasası & Termux Cihaz" },
    webstack: { label: "Siteler, DB & PM2", shortTitle: "Siteler, DB & PM2 Yönetimi" },
    systemd: { label: "Termux Servisler", shortTitle: "Termux Servisler (runit / sv)" },
  },
  en: {
    vault: { label: "Vault & Device", shortTitle: "Server Vault & Termux Device" },
    webstack: { label: "Sites, DB & PM2", shortTitle: "Sites, DB & PM2 Management" },
    systemd: { label: "Termux Services", shortTitle: "Termux Services (runit / sv)" },
  },
};

export function getNavLabel(
  locale: Locale,
  pageId: PageId,
  isTermux = false
): { label: string; shortTitle: string } {
  if (isTermux) {
    const override = TERMUX_NAV_OVERRIDES[locale][pageId];
    if (override) return override;
  }
  return NAV_LABELS[locale][pageId];
}

export const TRANSLATIONS: Record<Locale, Record<string, string>> = {
  tr: {
    // Sidebar
    "sidebar.ariaLabel": "Yan Menü",
    "sidebar.activeServer": "Aktif sunucu",
    "sidebar.connected": "Bağlı",
    "sidebar.ready": "Hazır",
    "sidebar.noServers": "Kayıtlı sunucu yok",
    "sidebar.addServer": "Sunucu Ekle",
    "sidebar.selectServerAria": "Aktif sunucu seçimi",
    "sidebar.os": "OS",
    "sidebar.type": "Tip",
    "sidebar.arch": "Mimari",
    "sidebar.ram": "RAM",
    "sidebar.navAria": "Çalışma Alanı Menüsü",
    "sidebar.group.install": "Kurulum",
    "sidebar.group.access": "Bağlantı",
    "sidebar.group.manage": "Yönetim",
    "sidebar.sshReady": "SSH Oturumu Hazır",
    "sidebar.sshDisconnected": "SSH Bağlı Değil",
    "sidebar.localVault": "Yerel kasa · Sıfır bulut",
    "sidebar.lang": "Dil",
    "sidebar.langAria": "Dil Seçici",
    "sidebar.langTr": "TR",
    "sidebar.langEn": "EN",
    "sidebar.theme": "Tema",
    "sidebar.themeAria": "Tema Seçici",
    "sidebar.themeWorkshop": "Atölye",
    "sidebar.themeCarbon": "Karbon",
    "sidebar.settings": "Ayarlar",
    "sidebar.updateAvailable": "Yeni sürüm",

    // Settings & Updates
    "settings.eyebrow": "Uygulama ayarları",
    "settings.title": "Dil, Tema & Uygulama Güncelleme",
    "settings.langTitle": "Arayüz dili",
    "settings.langDesc": "Uygulama metinleri ve menü etiketleri için aktif dili seçin. Tercih yerel olarak saklanır.",
    "settings.langTrTitle": "Türkçe (TR)",
    "settings.langTrDesc": "Varsayılan İsviçre Endüstriyel Türkçe arayüz",
    "settings.langEnTitle": "English (EN)",
    "settings.langEnDesc": "Full English workbench terminology",
    "settings.themeTitle": "Görünüm teması",
    "settings.themeDesc": "Atölye (açık arşiv taşı) veya Karbon (koyu kömür) tema arasında geçiş yapın. Kısayol: [T]",
    "settings.themeWorkshopTitle": "Atölye (Açık)",
    "settings.themeWorkshopDesc": "Arşiv taşı zemin · #F4F2EC / #181816",
    "settings.themeCarbonTitle": "Karbon (Koyu)",
    "settings.themeCarbonDesc": "Mat kömür zemin · #141413 / #ECEAE2",
    "settings.infoTitle": "Uygulama bilgisi",
    "settings.infoVersion": "Mevcut sürüm",
    "settings.infoRepo": "Kaynak depo",
    "settings.infoPlatform": "Hedef platform",
    "settings.infoHotkeys": "Kısayollar",
    "settings.infoHotkeysValue": "[T] Tema · [Q] Kuyruk · [1-9, 0] Sayfalar",
    "settings.updateTitle": "GitHub Releases güncelleme",
    "settings.updateStatusUpToDate": "Güncel",
    "settings.updateStatusAvailable": "Güncelleme mevcut",
    "settings.updateStatusUnchecked": "Kontrol bekleniyor",
    "settings.updateCurrent": "Kurulu sürüm",
    "settings.updateLatest": "En son sürüm",
    "settings.updateAsset": "Kurulum paketi",
    "settings.updatePublished": "Yayın tarihi",
    "settings.updateCheckBtn": "Güncellemeleri Kontrol Et",
    "settings.updateCheckingBtn": "Kontrol Ediliyor...",
    "settings.updateInstallBtn": "Güncellemeyi İndir ve Kur",
    "settings.updateOpenInstallBtn": "Paketi İndir ve Aç",
    "settings.updateInstallingBtn": "İndiriliyor & Kuruluyor...",
    "settings.updateRetryBtn": "Tekrar Dene",
    "settings.updateUpToDateMsg": "ForgeSSH güncel durumda. GitHub Releases üzerinde daha yeni bir sürüm bulunmuyor.",
    "settings.updateAvailableMsg": "Yeni bir sürüm hazır. İndirme tamamlandığında kurulum uygulama içinden başlatılır.",
    "settings.updateNoAssetMsg": "Yeni sürüm bulundu ancak bu platform için otomatik eşleşen kurulum paketi eki bulunamadı.",
    "settings.updateNotesTitle": "Sürüm notları",
    "settings.updateNoNotes": "Bu sürüm için ek sürüm notu girilmemiş.",
    "settings.updateReleasePage": "Sürüm Sayfası",
    "settings.updateOpenUrl": "Tarayıcıda Aç",
    "settings.updateCopyUrl": "Bağlantıyı Kopyala",
    "settings.updateCopied": "Kopyalandı",
    "settings.updateSecurityNote": "Yönlendirmeler yalnızca HTTPS github.com / githubusercontent.com ile sınırlıdır; GitHub SHA-256 özeti varsa otomatik doğrulanır.",
    "settings.updateMacGatekeeper": "macOS (imzasız derleme): Uygulamayı Applications klasörüne taşıdıktan sonra bir kez çalıştırın:",
    "settings.updateDesktopOnly": "Uygulama içi güncelleme yalnızca Tauri masaüstü derlemesinde çalışır.",
    "settings.updateProgressLabel": "İndirme & kurulum durumu",
    "settings.activeBadge": "Aktif",

    // Topbar
    "topbar.openMenuAria": "Menüyü Aç",
    "topbar.noServer": "Sunucu yok",
    "topbar.queue": "KUYRUK",
    "topbar.queueTitle": "Kurulum Kuyruğuna Git (Kısayol: Q)",
    "topbar.updateBtn": "Güncelle",
    "topbar.updateBtnTitle": "Yeni sürümü incele ve güncelle",

    // Global Update Banner
    "updateBanner.badge": "Güncelleme",
    "updateBanner.message": "Yeni sürüm yayınlandı:",
    "updateBanner.action": "Güncelleme Sayfasına Git →",
    "updateBanner.dismiss": "Gizle",

    // Queue Toast
    "toast.queueUpdated": "Kuyruk güncellendi",
    "toast.addedSuffix": "kurulum kuyruğuna eklendi",
    "toast.goToQueue": "Kuyruğa Git (Q) →",
    "toast.dismissAria": "Bildirimi Kapat",

    // Common Buttons & Actions
    "common.save": "Kaydet",
    "common.cancel": "İptal",
    "common.delete": "Sil",
    "common.edit": "Düzenle",
    "common.refresh": "Yenile",
    "common.loading": "Yükleniyor...",
    "common.search": "Ara",
    "common.filter": "Filtrele",
    "common.clear": "Temizle",
    "common.close": "Kapat",
    "common.apply": "Uygula",
    "common.run": "Çalıştır",
    "common.stop": "Durdur",
    "common.start": "Başlat",
    "common.restart": "Yeniden Başlat",
    "common.reload": "Yeniden Yükle",
    "common.copy": "Kopyala",
    "common.copied": "Kopyalandı",
    "common.back": "Geri",
    "common.confirm": "Onayla",
    "common.add": "Ekle",
    "common.remove": "Kaldır",
    "common.create": "Oluştur",

    // Empty States
    "empty.noData": "Veri bulunamadı",
    "empty.noServerSelected": "Seçili sunucu yok",
    "empty.connectFirst": "Önce Kasa sekmesinden bir sunucu ekleyin veya seçin.",
    "empty.queue": "Kurulum kuyruğu boş",

    // Status Labels
    "status.connected": "Bağlı",
    "status.disconnected": "Bağlı değil",
    "status.active": "Aktif",
    "status.inactive": "Pasif",
    "status.running": "Çalışıyor",
    "status.stopped": "Durdu",
    "status.installed": "Kurulu",
    "status.conflict": "Çakışma",
    "status.ready": "Hazır",
    "status.error": "Hata",
    "status.warning": "Uyarı",
    "status.ok": "Tamam",

    // Termux & Server Type
    "termux.badge": "Termux",
    "termux.serverTypeLabel": "Sunucu Tipi",
    "termux.typeAuto": "Otomatik",
    "termux.typeLinux": "Linux (Ubuntu/Debian)",
    "termux.typeTermux": "Termux (Android)",
    "termux.portHint": "Termux varsayılan SSH portu: 8022 · kullanıcı genelde u0_aXXX",
    "termux.rootWarning": "Termux rootsuz çalışır; kullanıcı adını whoami çıktısı (ör. u0_aXXX) ile kontrol edin.",
    "termux.deviceTitle": "Termux cihaz & donanım durumu",
    "termux.battery": "Batarya",
    "termux.wifi": "WI-FI",
    "termux.wakeLock": "Wake-lock",
    "termux.wakeLockOn": "Wake-Lock Aç",
    "termux.wakeLockOff": "Wake-Lock Kapat",
    "termux.storage": "Depolama",
    "termux.panelDetected": "Termux-panel tespit edildi",
    "termux.portsRestricted": "Android 10+ SELinux politikası /proc/net okumayı engellediği için açık port listesi salt-okunur alınamadı.",
    "termux.editServer": "Düzenle",
    "termux.cancelEdit": "Düzenlemeden Vazgeç",
  },
  en: {
    // Sidebar
    "sidebar.ariaLabel": "Sidebar Navigation",
    "sidebar.activeServer": "Active server",
    "sidebar.connected": "Connected",
    "sidebar.ready": "Ready",
    "sidebar.noServers": "No saved servers",
    "sidebar.addServer": "Add Server",
    "sidebar.selectServerAria": "Select active server",
    "sidebar.os": "OS",
    "sidebar.type": "Type",
    "sidebar.arch": "Arch",
    "sidebar.ram": "RAM",
    "sidebar.navAria": "Workspace Menu",
    "sidebar.group.install": "Install",
    "sidebar.group.access": "Access",
    "sidebar.group.manage": "Manage",
    "sidebar.sshReady": "SSH Session Ready",
    "sidebar.sshDisconnected": "SSH Disconnected",
    "sidebar.localVault": "Local vault · Zero cloud",
    "sidebar.lang": "Lang",
    "sidebar.langAria": "Language Selector",
    "sidebar.langTr": "TR",
    "sidebar.langEn": "EN",
    "sidebar.theme": "Theme",
    "sidebar.themeAria": "Theme Selector",
    "sidebar.themeWorkshop": "Workshop",
    "sidebar.themeCarbon": "Carbon",
    "sidebar.settings": "Settings",
    "sidebar.updateAvailable": "Update",

    // Settings & Updates
    "settings.eyebrow": "Application settings",
    "settings.title": "Language, Theme & App Updates",
    "settings.langTitle": "Interface language",
    "settings.langDesc": "Select the active language for workbench labels and controls. Saved locally.",
    "settings.langTrTitle": "Türkçe (TR)",
    "settings.langTrDesc": "Default Turkish technical workbench labels",
    "settings.langEnTitle": "English (EN)",
    "settings.langEnDesc": "Full English workbench terminology",
    "settings.themeTitle": "Appearance theme",
    "settings.themeDesc": "Switch between Workshop (light archival stone) and Carbon (dark matte charcoal). Shortcut: [T]",
    "settings.themeWorkshopTitle": "Workshop (Light)",
    "settings.themeWorkshopDesc": "Archival stone surface · #F4F2EC / #181816",
    "settings.themeCarbonTitle": "Carbon (Dark)",
    "settings.themeCarbonDesc": "Matte charcoal surface · #141413 / #ECEAE2",
    "settings.infoTitle": "Application info",
    "settings.infoVersion": "Current version",
    "settings.infoRepo": "Source repository",
    "settings.infoPlatform": "Target platform",
    "settings.infoHotkeys": "Shortcuts",
    "settings.infoHotkeysValue": "[T] Theme · [Q] Queue · [1-9, 0] Pages",
    "settings.updateTitle": "GitHub Releases updater",
    "settings.updateStatusUpToDate": "Up to date",
    "settings.updateStatusAvailable": "Update available",
    "settings.updateStatusUnchecked": "Not checked",
    "settings.updateCurrent": "Installed version",
    "settings.updateLatest": "Latest release",
    "settings.updateAsset": "Installer asset",
    "settings.updatePublished": "Published at",
    "settings.updateCheckBtn": "Check for Updates",
    "settings.updateCheckingBtn": "Checking...",
    "settings.updateInstallBtn": "Download & Install Update",
    "settings.updateOpenInstallBtn": "Download & Open Package",
    "settings.updateInstallingBtn": "Downloading & Installing...",
    "settings.updateRetryBtn": "Retry",
    "settings.updateUpToDateMsg": "ForgeSSH is up to date. No newer version is published on GitHub Releases.",
    "settings.updateAvailableMsg": "A new release is ready. Once downloaded, installation launches directly from the app.",
    "settings.updateNoAssetMsg": "A newer release exists, but no matching installer asset was found for this platform.",
    "settings.updateNotesTitle": "Release notes",
    "settings.updateNoNotes": "No release notes provided for this version.",
    "settings.updateReleasePage": "Release URL",
    "settings.updateOpenUrl": "Open in Browser",
    "settings.updateCopyUrl": "Copy Link",
    "settings.updateCopied": "Copied",
    "settings.updateSecurityNote": "Redirects are locked to HTTPS github.com / githubusercontent.com; GitHub SHA-256 digests are verified automatically when present.",
    "settings.updateMacGatekeeper": "macOS (unsigned build): After dragging the app to Applications, run once:",
    "settings.updateDesktopOnly": "In-app updates require the Tauri desktop build.",
    "settings.updateProgressLabel": "Download & install progress",
    "settings.activeBadge": "Active",

    // Topbar
    "topbar.openMenuAria": "Open Menu",
    "topbar.noServer": "No server",
    "topbar.queue": "QUEUE",
    "topbar.queueTitle": "Go to Install Queue (Shortcut: Q)",
    "topbar.updateBtn": "Update",
    "topbar.updateBtnTitle": "Review and install the new release",

    // Global Update Banner
    "updateBanner.badge": "Update",
    "updateBanner.message": "New release available:",
    "updateBanner.action": "Open Updater →",
    "updateBanner.dismiss": "Dismiss",

    // Queue Toast
    "toast.queueUpdated": "Queue updated",
    "toast.addedSuffix": "added to install queue",
    "toast.goToQueue": "Go to Queue (Q) →",
    "toast.dismissAria": "Dismiss Notification",

    // Common Buttons & Actions
    "common.save": "Save",
    "common.cancel": "Cancel",
    "common.delete": "Delete",
    "common.edit": "Edit",
    "common.refresh": "Refresh",
    "common.loading": "Loading...",
    "common.search": "Search",
    "common.filter": "Filter",
    "common.clear": "Clear",
    "common.close": "Close",
    "common.apply": "Apply",
    "common.run": "Run",
    "common.stop": "Stop",
    "common.start": "Start",
    "common.restart": "Restart",
    "common.reload": "Reload",
    "common.copy": "Copy",
    "common.copied": "Copied",
    "common.back": "Back",
    "common.confirm": "Confirm",
    "common.add": "Add",
    "common.remove": "Remove",
    "common.create": "Create",

    // Empty States
    "empty.noData": "No data found",
    "empty.noServerSelected": "No server selected",
    "empty.connectFirst": "Add or select a server from the Vault first.",
    "empty.queue": "Install queue is empty",

    // Status Labels
    "status.connected": "Connected",
    "status.disconnected": "Disconnected",
    "status.active": "Active",
    "status.inactive": "Inactive",
    "status.running": "Running",
    "status.stopped": "Stopped",
    "status.installed": "Installed",
    "status.conflict": "Conflict",
    "status.ready": "Ready",
    "status.error": "Error",
    "status.warning": "Warning",
    "status.ok": "Ok",

    // Termux & Server Type
    "termux.badge": "Termux",
    "termux.serverTypeLabel": "Server Type",
    "termux.typeAuto": "Auto",
    "termux.typeLinux": "Linux (Ubuntu/Debian)",
    "termux.typeTermux": "Termux (Android)",
    "termux.portHint": "Default Termux SSH port: 8022 · user is usually u0_aXXX",
    "termux.rootWarning": "Termux runs non-root; verify username via whoami (e.g. u0_aXXX).",
    "termux.deviceTitle": "Termux device & telemetry",
    "termux.battery": "Battery",
    "termux.wifi": "WI-FI",
    "termux.wakeLock": "Wake-lock",
    "termux.wakeLockOn": "Acquire Wake-Lock",
    "termux.wakeLockOff": "Release Wake-Lock",
    "termux.storage": "Storage",
    "termux.panelDetected": "Termux-panel detected",
    "termux.portsRestricted": "Android 10+ SELinux blocks /proc/net reads, so listening ports cannot be listed unprivileged.",
    "termux.editServer": "Edit",
    "termux.cancelEdit": "Cancel Edit",
  },
};

export type TranslationKey = keyof (typeof TRANSLATIONS)["tr"];

/**
 * Helper for non-hook consumers (e.g. Zustand actions) to resolve a translation key.
 */
export function translate(locale: Locale, key: string, fallback?: string): string {
  return TRANSLATIONS[locale][key] ?? TRANSLATIONS.tr[key] ?? fallback ?? key;
}

/**
 * React hook exposing active locale, locale setter, translation helper `t`, and navigation labels `nav`.
 */
export function useI18n() {
  const locale = useAppStore((s) => s.locale);
  const setLocale = useAppStore((s) => s.setLocale);

  const t = useCallback(
    (key: string, fallback?: string): string => translate(locale, key, fallback),
    [locale]
  );

  const nav = useCallback(
    (pageId: PageId, isTermux = false): { label: string; shortTitle: string } =>
      getNavLabel(locale, pageId, isTermux),
    [locale]
  );

  return { locale, setLocale, t, nav };
}
