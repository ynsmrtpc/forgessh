import type {
  DbEngine,
  WebAccessMode,
  WebProviderKind,
  WebSiteType,
} from "../../lib/types";

export function formatBytesCompact(bytes?: number | null): string {
  if (bytes === null || bytes === undefined || !Number.isFinite(bytes) || bytes < 0) {
    return "—";
  }
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function formatDbEngine(engine: DbEngine): string {
  switch (engine) {
    case "mariadb":
      return "MariaDB";
    case "mysql":
      return "MySQL";
    case "postgresql":
      return "PostgreSQL";
    default:
      return "Bilinmiyor";
  }
}

export function formatSiteType(siteType: WebSiteType): string {
  switch (siteType) {
    case "php":
      return "PHP";
    case "static":
      return "STATİK";
    case "proxy":
      return "PROXY";
  }
}

export function formatAccessMode(mode: WebAccessMode): string {
  switch (mode) {
    case "aapanel_api":
      return "SSH TÜNEL · API";
    case "ssh_native":
      return "SSH · YEREL";
    case "ssh_readonly":
      return "SALT-OKUNUR SSH";
  }
}

export function getAccessModeVariant(
  mode: WebAccessMode
): "ok" | "warn" | "accent" | "default" {
  switch (mode) {
    case "aapanel_api":
      return "ok";
    case "ssh_native":
      return "ok";
    case "ssh_readonly":
      return "warn";
  }
}

export function getProviderShortLabel(provider: WebProviderKind): string {
  switch (provider) {
    case "aapanel":
      return "AAPANEL";
    case "native_linux":
      return "NATIVE LINUX";
    case "termux":
      return "TERMUX WEB";
    case "none":
      return "TESPİT EDİLMEDİ";
  }
}

export function extractErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof Error && err.message.trim()) return err.message.trim();
  if (typeof err === "string" && err.trim()) return err.trim();
  return fallback;
}

export function getSslExpiryTone(
  daysLeft?: number | null
): "ok" | "warn" | "err" | "default" {
  if (daysLeft === null || daysLeft === undefined || !Number.isFinite(daysLeft)) {
    return "default";
  }
  if (daysLeft <= 7) return "err";
  if (daysLeft <= 14) return "warn";
  return "ok";
}

export function formatPm2Status(status: string): {
  label: string;
  led: "ok" | "warn" | "err" | "accent";
  tag: "ok" | "warn" | "err" | "accent" | "default";
} {
  const normalized = status.trim().toLowerCase();
  if (normalized === "online" || normalized === "running") {
    return { label: "ÇEVRİMİÇİ", led: "ok", tag: "ok" };
  }
  if (normalized === "launching" || normalized === "stopping") {
    return { label: normalized.toUpperCase(), led: "warn", tag: "warn" };
  }
  if (normalized === "errored" || normalized === "error") {
    return { label: "HATA", led: "err", tag: "err" };
  }
  if (normalized === "stopped") {
    return { label: "DURDU", led: "warn", tag: "default" };
  }
  return { label: normalized.toUpperCase() || "BİLİNMİYOR", led: "warn", tag: "default" };
}
