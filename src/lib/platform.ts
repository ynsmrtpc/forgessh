import {
  NAV_ITEMS,
  type NavItemSpec,
  type PageId,
  type RecipeSpec,
  type ServerInventory,
  type ServerProfile,
} from "./types";
import { tr } from "./tr";

/** Arka uçtaki planner/mod.rs SWAP_COMMANDS ile aynı adımlar. */
export const SWAP_INSTALL_STEPS = [
  "sudo fallocate -l 2G /swapfile && sudo chmod 600 /swapfile && sudo mkswap /swapfile && sudo swapon /swapfile",
  "grep -q '^/swapfile ' /etc/fstab || echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab >/dev/null",
];

export const DEFAULT_LINUX_PORT = "22";
export const DEFAULT_TERMUX_PORT = "8022";
export const TERMUX_DEFAULT_PREFIX = "/data/data/com.termux/files/usr";
export const TERMUX_DEFAULT_HOME = "/data/data/com.termux/files/home";

export interface QuickTerminalCommand {
  cmd: string;
  label: string;
}

export const LINUX_QUICK_COMMANDS: readonly QuickTerminalCommand[] = [
  { cmd: "uname -a", label: "uname -a" },
  { cmd: "free -m", label: "free -m" },
  { cmd: "ss -tulpn", label: "ss -tulpn" },
  { cmd: "docker ps", label: "docker ps" },
] as const;

export const TERMUX_QUICK_COMMANDS: readonly QuickTerminalCommand[] = [
  { cmd: "pkg update", label: "pkg update" },
  {
    cmd: "sv status $PREFIX/var/service/*",
    label: "sv status",
  },
  { cmd: "termux-battery-status", label: "battery" },
  { cmd: "ls ~/sites", label: "ls ~/sites" },
  { cmd: "ps -e -o pid,rss,pcpu,args", label: "ps" },
] as const;

/**
 * Resolves whether the given server should be treated as Termux/Android.
 * Explicit `serverType` overrides discovery metadata.
 */
export function isTermuxServer(
  server?: ServerProfile | null,
  inventory?: ServerInventory | null
): boolean {
  if (server?.serverType === "termux") return true;
  if (server?.serverType === "linux") return false;
  return Boolean(server?.isTermux || inventory?.isTermux);
}

/**
 * Returns visible navigation items with gap-free sequential indices (01, 02, ...).
 * Docker is hidden on Termux servers.
 */
export function getVisibleNavItems(isTermux: boolean): NavItemSpec[] {
  const filtered = isTermux
    ? NAV_ITEMS.filter((item) => item.id !== "docker")
    : [...NAV_ITEMS];

  return filtered.map((item, idx) => ({
    ...item,
    index: String(idx + 1).padStart(2, "0"),
  }));
}

export type NavGroupId = "home" | "install" | "access" | "manage";

export interface NavGroup {
  id: NavGroupId;
  items: NavItemSpec[];
}

const NAV_GROUP_PAGES: readonly { id: NavGroupId; pages: readonly PageId[] }[] = [
  { id: "home", pages: ["overview"] },
  { id: "install", pages: ["catalog", "profiles", "queue"] },
  { id: "access", pages: ["terminal", "vault"] },
  { id: "manage", pages: ["docker", "webstack", "cron", "systemd", "files"] },
];

/**
 * Sol menü grupları. Numara sırasını korur; Ayarlar menünün altında ayrı durur.
 */
export function getNavGroups(isTermux: boolean): NavGroup[] {
  const items = getVisibleNavItems(isTermux);
  return NAV_GROUP_PAGES.map((group) => ({
    id: group.id,
    items: items.filter((item) => group.pages.includes(item.id)),
  }));
}

export function getTermuxHomeDir(inventory?: ServerInventory | null): string {
  const raw = inventory?.homeDir?.trim();
  return raw && raw.startsWith("/") ? raw.replace(/\/+$/, "") : TERMUX_DEFAULT_HOME;
}

export function getTermuxPrefixDir(inventory?: ServerInventory | null): string {
  const raw = inventory?.prefixDir?.trim();
  return raw && raw.startsWith("/") ? raw.replace(/\/+$/, "") : TERMUX_DEFAULT_PREFIX;
}

export function getTermuxDefaultPath(inventory?: ServerInventory | null): string {
  return getTermuxHomeDir(inventory);
}

export function getTermuxBookmarks(inventory?: ServerInventory | null): string[] {
  const home = getTermuxHomeDir(inventory);
  const prefix = getTermuxPrefixDir(inventory);
  return [
    home,
    `${prefix}/etc`,
    `${prefix}/var/log`,
    `${home}/sites`,
    `${home}/www`,
    `${home}/backups`,
    `${home}/storage/shared`,
    `${home}/.ssh`,
  ];
}

export function isRecipeCompatibleWithTermux(recipe: RecipeSpec): boolean {
  return recipe.supported_os.some((os) => {
    const normalized = os.trim().toLowerCase();
    return normalized.includes("termux") || normalized.includes("android");
  });
}

export function formatDurationSeconds(seconds?: number | null): string {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds) || seconds < 0) {
    return "—";
  }
  const s = Math.floor(seconds);
  if (s < 60) return tr("{0} sn", s);
  const m = Math.floor(s / 60);
  if (m < 60) return tr("{0} dk", m);
  const h = Math.floor(m / 60);
  const remM = m % 60;
  if (h < 24) return remM > 0 ? tr("{0} sa {1} dk", h, remM) : tr("{0} sa", h);
  const d = Math.floor(h / 24);
  const remH = h % 24;
  return remH > 0 ? tr("{0} g {1} sa", d, remH) : tr("{0} g", d);
}

export function formatAgeSeconds(seconds?: number | null): string {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds) || seconds < 0) {
    return tr("canlı");
  }
  if (seconds < 5) return tr("az önce");
  if (seconds < 60) return tr("{0} sn önce", Math.floor(seconds));
  const m = Math.floor(seconds / 60);
  if (m < 60) return tr("{0} dk önce", m);
  const h = Math.floor(m / 60);
  return tr("{0} sa önce", h);
}
