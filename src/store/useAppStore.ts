import { create } from "zustand";
import { BUILT_IN_PROFILES } from "../lib/fallbackData";
import type { HostKeyChange } from "../lib/hostKey";
import { translate } from "../lib/i18n";
import { applyLocaleAttribute, detectSystemLocale } from "../lib/locale";
import {
  ipcCancelQueue,
  ipcCheckAppUpdate,
  ipcDeleteServer,
  ipcDiscoverServer,
  ipcDownloadAndInstallUpdate,
  ipcExecuteQueuePlan,
  ipcGetAppVersion,
  ipcGetMockMode,
  ipcListenAppUpdateProgress,
  ipcListenInstallLogs,
  ipcListServers,
  ipcLoadRecipes,
  ipcSaveServer,
  ipcSetMockMode,
  ipcTrustHostKey,
  isTauriRuntime,
  onHostKeyChange,
} from "../lib/ipc";
import type {
  AppUpdateCheck,
  AppUpdateProgressEvent,
  InstallLogEvent,
  Locale,
  PageId,
  QueueItem,
  QueueToastState,
  RecipeSpec,
  ServerInventory,
  ServerProfile,
  StackProfile,
  ThemeMode,
  VaultServerInput,
} from "../lib/types";
import { setCurrentLocale, tr, trBackend } from "../lib/tr";

const TOAST_DURATION_MS = 4500;
const MAX_TERMINAL_LOG_LINES = 50;
const THEME_STORAGE_KEY = "forgessh.theme";

const LOG_FLUSH_MS = 100;
/** Arka uçtaki SshError::Cancelled iletisi. */
const CANCELLED_MESSAGE = "Kurulum durduruldu";
const PROFILES_STORAGE_KEY = "forgessh.stackProfiles";

function isStackProfile(value: unknown): value is StackProfile {
  const profile = value as StackProfile | null;
  return (
    typeof profile?.id === "string" &&
    typeof profile.name === "string" &&
    typeof profile.description === "string" &&
    Array.isArray(profile.recipeIds)
  );
}

function loadCustomProfiles(): StackProfile[] {
  try {
    const parsed: unknown = JSON.parse(
      localStorage.getItem(PROFILES_STORAGE_KEY) ?? "[]"
    );
    return Array.isArray(parsed) ? parsed.filter(isStackProfile) : [];
  } catch {
    return [];
  }
}

function saveCustomProfiles(profiles: StackProfile[]): void {
  try {
    localStorage.setItem(
      PROFILES_STORAGE_KEY,
      JSON.stringify(profiles.filter((p) => !p.builtIn))
    );
  } catch {
    // Ignore storage access errors in restricted contexts.
  }
}

function detectInitialTheme(): ThemeMode {
  try {
    if (typeof localStorage !== "undefined") {
      const stored = localStorage.getItem(THEME_STORAGE_KEY);
      if (stored === "atolye" || stored === "karbon") {
        return stored;
      }
    }
  } catch {
    // Ignore storage access errors in restricted contexts.
  }
  return "atolye";
}

function applyThemeAttribute(theme: ThemeMode): void {
  if (typeof document !== "undefined") {
    document.documentElement.setAttribute("data-theme", theme);
  }
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    }
  } catch {
    // Ignore storage access errors in restricted contexts.
  }
}

const initialTheme = detectInitialTheme();
applyThemeAttribute(initialTheme);

const initialLocale = detectSystemLocale();
setCurrentLocale(initialLocale);
if (typeof document !== "undefined") {
  document.documentElement.lang = initialLocale;
}

let toastTimer: ReturnType<typeof setTimeout> | null = null;

function clearToastTimer(): void {
  if (toastTimer !== null) {
    clearTimeout(toastTimer);
    toastTimer = null;
  }
}

function formatErrorMessage(err: unknown): string {
  if (err instanceof Error && err.message.trim()) return err.message;
  if (typeof err === "string" && err.trim()) return err;
  return tr("Bilinmeyen bir hata oluştu.");
}

const EMPTY_TOAST: QueueToastState = {
  visible: false,
  message: "",
  itemName: "",
};

export interface AppState {
  theme: ThemeMode;
  setTheme: (theme: ThemeMode) => void;
  toggleTheme: () => void;
  locale: Locale;
  setLocale: (locale: Locale) => void;
  activePage: PageId;
  setActivePage: (page: PageId) => void;
  mockMode: boolean;
  setMockMode: (enabled: boolean) => Promise<void>;
  servers: ServerProfile[];
  activeServerId: string;
  setActiveServerId: (serverId: string) => void;
  saveServer: (input: VaultServerInput) => Promise<ServerProfile>;
  deleteServer: (serverId: string) => Promise<void>;
  inventories: Record<string, ServerInventory>;
  inventoryErrors: Record<string, string>;
  /** Kullanıcı onayı bekleyen SSH anahtar değişiklikleri (sunucu kimliğine göre). */
  hostKeyChanges: Record<string, HostKeyChange>;
  trustHostKey: (serverId: string, fingerprint: string) => Promise<void>;
  /** Kimlik onaylanınca artar; açık sayfa yeniden bağlanıp verisini tazeler. */
  connectionEpoch: number;
  scanningServerId: string | null;
  refreshInventory: (serverId?: string) => Promise<ServerInventory | null>;
  recipes: RecipeSpec[];
  recipesLoading: boolean;
  recipesError: string | null;
  loadRecipes: () => Promise<RecipeSpec[]>;
  profiles: StackProfile[];
  addStackProfile: (profile: StackProfile) => void;
  deleteStackProfile: (id: string) => void;
  queue: QueueItem[];
  queueFlashTick: number;
  addToQueue: (item: QueueItem) => void;
  removeFromQueue: (id: string) => void;
  clearQueue: () => void;
  updateQueuePortOverride: (
    itemId: string,
    originalPort: number,
    newPort: number
  ) => void;
  installLogs: InstallLogEvent[];
  isExecutingQueue: boolean;
  executeQueue: () => Promise<void>;
  /** "after": çalışan komut bitince durur; "now": komut sonlandırılır. */
  cancelRequested: null | "after" | "now";
  cancelQueue: () => Promise<void>;
  terminalLogBuffer: string[];
  appendTerminalLog: (line: string) => void;
  appVersion: string;
  updateCheck: AppUpdateCheck | null;
  checkingUpdate: boolean;
  updateError: string | null;
  updateProgress: AppUpdateProgressEvent | null;
  installingUpdate: boolean;
  updateNotice: string | null;
  dismissedUpdateVersion: string | null;
  lastUpdateCheckAt: number | null;
  dismissUpdateBanner: (version: string) => void;
  checkForUpdates: (options?: { silent?: boolean }) => Promise<AppUpdateCheck | null>;
  installAppUpdate: () => Promise<void>;
  bootstrap: () => Promise<void>;
  toast: QueueToastState;
  dismissToast: () => void;
}

export const useAppStore = create<AppState>((set, get) => ({
  theme: initialTheme,
  setTheme: (theme) => {
    applyThemeAttribute(theme);
    set({ theme });
  },
  toggleTheme: () => {
    const next: ThemeMode = get().theme === "atolye" ? "karbon" : "atolye";
    applyThemeAttribute(next);
    set({ theme: next });
  },
  locale: initialLocale,
  setLocale: (locale) => {
    applyLocaleAttribute(locale);
    setCurrentLocale(locale);
    set({ locale });
  },
  activePage: "overview",
  setActivePage: (activePage) => set({ activePage }),
  mockMode: false,
  setMockMode: async (enabled) => {
    const confirmed = await ipcSetMockMode(enabled);
    set({ mockMode: confirmed });
    if (isTauriRuntime()) {
      const loadedServers = await ipcListServers();
      const currentActive = get().activeServerId;
      const nextActive = loadedServers.some((s) => s.id === currentActive)
        ? currentActive
        : (loadedServers[0]?.id ?? "");
      set({ servers: loadedServers, activeServerId: nextActive });
      if (nextActive) {
        await get().refreshInventory(nextActive);
      }
    }
  },
  servers: [],
  activeServerId: "",
  setActiveServerId: (activeServerId) => {
    set({ activeServerId });
    if (activeServerId && !get().inventories[activeServerId]) {
      void get().refreshInventory(activeServerId);
    }
  },
  saveServer: async (input) => {
    const saved = await ipcSaveServer(input);
    set((state) => {
      const exists = state.servers.some((s) => s.id === saved.id);
      const nextServers = exists
        ? state.servers.map((s) => (s.id === saved.id ? saved : s))
        : [...state.servers, saved];
      const { [saved.id]: _staleInv, ...restInventories } = state.inventories;
      const { [saved.id]: _staleErr, ...restErrors } = state.inventoryErrors;
      const { [saved.id]: _staleKey, ...restKeyChanges } = state.hostKeyChanges;
      return {
        servers: nextServers,
        activeServerId: saved.id,
        inventories: restInventories,
        inventoryErrors: restErrors,
        hostKeyChanges: restKeyChanges,
      };
    });
    if (isTauriRuntime()) {
      void get().refreshInventory(saved.id);
    }
    return saved;
  },
  deleteServer: async (serverId) => {
    await ipcDeleteServer(serverId);
    set((state) => {
      const nextServers = state.servers.filter((s) => s.id !== serverId);
      const { [serverId]: _removed, ...restInventories } = state.inventories;
      const { [serverId]: _removedErr, ...restErrors } = state.inventoryErrors;
      const nextActiveId =
        state.activeServerId === serverId
          ? (nextServers[0]?.id ?? "")
          : state.activeServerId;
      return {
        servers: nextServers,
        inventories: restInventories,
        inventoryErrors: restErrors,
        activeServerId: nextActiveId,
      };
    });
  },
  inventories: {},
  inventoryErrors: {},
  hostKeyChanges: {},
  trustHostKey: async (serverId, fingerprint) => {
    await ipcTrustHostKey(serverId, fingerprint);
    set((state) => {
      const { [serverId]: _staleInv, ...restInventories } = state.inventories;
      const { [serverId]: _accepted, ...restKeyChanges } = state.hostKeyChanges;
      return {
        inventories: restInventories,
        hostKeyChanges: restKeyChanges,
        servers: state.servers.map((s) =>
          s.id === serverId ? { ...s, sshHostKeyFingerprint: fingerprint } : s
        ),
      };
    });
    await get().refreshInventory(serverId);
    set((state) => ({ connectionEpoch: state.connectionEpoch + 1 }));
  },
  connectionEpoch: 0,
  scanningServerId: null,
  refreshInventory: async (serverId) => {
    const targetId = serverId ?? get().activeServerId;
    if (!targetId || !isTauriRuntime()) return null;

    set((state) => {
      const { [targetId]: _prevErr, ...restErrors } = state.inventoryErrors;
      return {
        scanningServerId: targetId,
        inventoryErrors: restErrors,
      };
    });
    try {
      const inv = await ipcDiscoverServer(targetId);
      if (inv) {
        const { [targetId]: _resolved, ...restKeyChanges } =
          get().hostKeyChanges;
        set((state) => ({
          hostKeyChanges: restKeyChanges,
          inventories: { ...state.inventories, [targetId]: inv },
          servers: state.servers.map((s) =>
            s.id === targetId
              ? {
                  ...s,
                  osLabel: inv.osPrettyName,
                  arch: inv.arch,
                  ramTotalMb: inv.ramTotalMb,
                  swapTotalMb: inv.swapTotalMb,
                  isTermux:
                    s.serverType === "termux"
                      ? true
                      : s.serverType === "linux"
                        ? false
                        : Boolean(inv.isTermux ?? s.isTermux),
                  connected: true,
                }
              : s
          ),
        }));
      }
      return inv;
    } catch (err) {
      const message = formatErrorMessage(err);
      set((state) => ({
        inventoryErrors: { ...state.inventoryErrors, [targetId]: message },
      }));
      return null;
    } finally {
      if (get().scanningServerId === targetId) {
        set({ scanningServerId: null });
      }
    }
  },
  recipes: [],
  recipesLoading: false,
  recipesError: null,
  loadRecipes: async () => {
    if (!isTauriRuntime()) {
      set({ recipes: [], recipesLoading: false, recipesError: null });
      return [];
    }
    set({ recipesLoading: true, recipesError: null });
    try {
      const loaded = await ipcLoadRecipes();
      set({ recipes: loaded, recipesError: null });
      return loaded;
    } catch (err) {
      set({ recipesError: formatErrorMessage(err) });
      return [];
    } finally {
      set({ recipesLoading: false });
    }
  },
  profiles: [...BUILT_IN_PROFILES, ...loadCustomProfiles()],
  addStackProfile: (profile) => {
    set((state) => {
      const exists = state.profiles.some((p) => p.id === profile.id);
      return {
        profiles: exists
          ? state.profiles.map((p) => (p.id === profile.id ? profile : p))
          : [...state.profiles, profile],
      };
    });
    saveCustomProfiles(get().profiles);
  },
  deleteStackProfile: (id) => {
    set((state) => ({
      profiles: state.profiles.filter((p) => p.id !== id),
    }));
    saveCustomProfiles(get().profiles);
  },
  queue: [],
  queueFlashTick: 0,
  addToQueue: (item) => {
    const alreadyQueued = get().queue.some(
      (existing) => existing.recipeId === item.recipeId
    );
    if (alreadyQueued) {
      return;
    }

    clearToastTimer();
    set((state) => ({
      queue: [...state.queue, item],
      queueFlashTick: state.queueFlashTick + 1,
      toast: {
        visible: true,
        message: `${item.name} ${translate(get().locale, "toast.addedSuffix")}`,
        itemName: item.name,
      },
    }));

    toastTimer = setTimeout(() => {
      toastTimer = null;
      set((state) => ({
        toast: { ...state.toast, visible: false },
      }));
    }, TOAST_DURATION_MS);
  },
  removeFromQueue: (id) =>
    set((state) => ({
      queue: state.queue.filter((item) => item.id !== id),
    })),
  clearQueue: () => set({ queue: [] }),
  updateQueuePortOverride: (itemId, originalPort, newPort) => {
    if (!Number.isFinite(newPort) || newPort < 1 || newPort > 65535) return;
    set((state) => ({
      queue: state.queue.map((item) => {
        if (item.id !== itemId) return item;
        const nextOverrides: Record<number, number> = {
          ...(item.portOverrides ?? {}),
        };
        if (newPort === originalPort) {
          delete nextOverrides[originalPort];
        } else {
          nextOverrides[originalPort] = Math.trunc(newPort);
        }
        return {
          ...item,
          portOverrides:
            Object.keys(nextOverrides).length > 0 ? nextOverrides : undefined,
        };
      }),
    }));
  },
  installLogs: [],
  isExecutingQueue: false,
  executeQueue: async () => {
    const { isExecutingQueue, queue, activeServerId } = get();
    if (isExecutingQueue || queue.length === 0 || !activeServerId) return;
    if (!isTauriRuntime()) return;

    // Çıktı satır satır canlı gelir; her satırda yeniden çizmemek için kısa aralıklarla toplu yazılır.
    let pending: InstallLogEvent[] = [];
    let flushTimer: ReturnType<typeof setTimeout> | null = null;
    const flushLogs = () => {
      if (flushTimer !== null) clearTimeout(flushTimer);
      flushTimer = null;
      if (pending.length === 0) return;
      const batch = pending;
      pending = [];
      set((state) => ({
        installLogs: [...state.installLogs, ...batch],
        terminalLogBuffer: [
          ...state.terminalLogBuffer,
          ...batch.map(
            (event) =>
              `[${event.level.toUpperCase()}] ${event.itemName}: ${event.line}`
          ),
        ].slice(-MAX_TERMINAL_LOG_LINES),
      }));
    };
    const pushLog = (event: InstallLogEvent) => {
      pending.push(event);
      flushTimer ??= setTimeout(flushLogs, LOG_FLUSH_MS);
    };

    set({ isExecutingQueue: true, installLogs: [], cancelRequested: null });

    let unlisten: (() => void) | null = null;
    try {
      unlisten = await ipcListenInstallLogs((event) => {
        pushLog(event);
      });
      const updatedInventory = await ipcExecuteQueuePlan(
        activeServerId,
        queue
      );
      if (updatedInventory) {
        set((state) => ({
          inventories: {
            ...state.inventories,
            [activeServerId]: updatedInventory,
          },
          servers: state.servers.map((s) =>
            s.id === activeServerId ? { ...s, connected: true } : s
          ),
          queue: [],
        }));
      }
    } catch (err) {
      flushLogs();
      const line = formatErrorMessage(err);
      const last = get().installLogs[get().installLogs.length - 1];
      if (last?.level !== "err" || last.line !== line) {
        pushLog({
          serverId: activeServerId,
          stepIndex: last?.stepIndex ?? 0,
          totalSteps: last?.totalSteps ?? queue.length,
          itemName: last?.itemName ?? tr("Kurulum"),
          level: line === trBackend(CANCELLED_MESSAGE) ? "cancelled" : "err",
          line,
          timestamp: new Date().toISOString(),
        });
      }
    } finally {
      flushLogs();
      if (unlisten) {
        unlisten();
      }
      // Zırhlama SSH portunu değiştirmiş olabilir; sonraki bir adım hata verse bile kaydı tazele.
      if (queue.some((item) => item.sshPortAfter)) {
        const servers = await ipcListServers().catch(() => null);
        if (servers) set({ servers });
      }
      set({ isExecutingQueue: false, cancelRequested: null });
    }
  },
  cancelRequested: null,
  cancelQueue: async () => {
    const { isExecutingQueue, cancelRequested } = get();
    if (!isExecutingQueue || cancelRequested === "now") return;
    const force = cancelRequested === "after";
    set({ cancelRequested: force ? "now" : "after" });
    await ipcCancelQueue(force);
  },
  terminalLogBuffer: [],
  appendTerminalLog: (line) => {
    const trimmed = line.replace(/\r?\n$/, "");
    if (!trimmed) return;
    set((state) => ({
      terminalLogBuffer: [...state.terminalLogBuffer, trimmed].slice(
        -MAX_TERMINAL_LOG_LINES
      ),
    }));
  },
  appVersion: "0.3.0",
  updateCheck: null,
  checkingUpdate: false,
  updateError: null,
  updateProgress: null,
  installingUpdate: false,
  updateNotice: null,
  dismissedUpdateVersion: null,
  lastUpdateCheckAt: null,
  dismissUpdateBanner: (version) => set({ dismissedUpdateVersion: version }),
  checkForUpdates: async (options) => {
    if (get().checkingUpdate) return get().updateCheck;
    const silent = Boolean(options?.silent);
    set({
      checkingUpdate: true,
      ...(silent ? {} : { updateError: null, updateNotice: null }),
    });
    try {
      const check = await ipcCheckAppUpdate();
      set({
        updateCheck: check,
        appVersion: check.currentVersion || get().appVersion,
        updateError: null,
        lastUpdateCheckAt: Date.now(),
      });
      return check;
    } catch (err) {
      if (!silent) {
        set({ updateError: formatErrorMessage(err) });
      }
      return null;
    } finally {
      set({ checkingUpdate: false });
    }
  },
  installAppUpdate: async () => {
    const { updateCheck, installingUpdate } = get();
    if (
      installingUpdate ||
      !updateCheck?.assetDownloadUrl ||
      !updateCheck.assetName
    ) {
      return;
    }

    set({
      installingUpdate: true,
      updateError: null,
      updateNotice: null,
      updateProgress: {
        stage: "downloading",
        downloadedBytes: 0,
        totalBytes: updateCheck.assetSizeBytes ?? null,
        percent: 0,
        message: `${updateCheck.assetName} indiriliyor...`,
      },
    });

    let unlisten: (() => void) | null = null;
    try {
      unlisten = await ipcListenAppUpdateProgress((event) => {
        set({ updateProgress: event });
      });
      const result = await ipcDownloadAndInstallUpdate(
        updateCheck.assetDownloadUrl,
        updateCheck.assetName
      );
      set({ updateNotice: result.message });
    } catch (err) {
      set({ updateError: formatErrorMessage(err) });
    } finally {
      if (unlisten) {
        unlisten();
      }
      set({ installingUpdate: false });
    }
  },
  bootstrap: async () => {
    if (!isTauriRuntime()) {
      return;
    }
    set({ recipesLoading: true });
    const [mockResult, serversResult, recipesResult, versionResult] =
      await Promise.allSettled([
        ipcGetMockMode(),
        ipcListServers(),
        ipcLoadRecipes(),
        ipcGetAppVersion(),
      ]);

    const mockMode =
      mockResult.status === "fulfilled" ? mockResult.value : get().mockMode;
    const loadedServers =
      serversResult.status === "fulfilled" ? serversResult.value : get().servers;
    const loadedRecipes =
      recipesResult.status === "fulfilled" ? recipesResult.value : get().recipes;
    const recipesError =
      recipesResult.status === "rejected"
        ? formatErrorMessage(recipesResult.reason)
        : null;
    const appVersion =
      versionResult.status === "fulfilled" && versionResult.value
        ? versionResult.value
        : get().appVersion;

    const currentActive = get().activeServerId;
    const nextActiveId = loadedServers.some((s) => s.id === currentActive)
      ? currentActive
      : (loadedServers[0]?.id ?? "");

    set({
      mockMode,
      servers: loadedServers,
      recipes: loadedRecipes,
      recipesLoading: false,
      recipesError,
      appVersion,
      activeServerId: nextActiveId,
    });
    if (nextActiveId) {
      void get().refreshInventory(nextActiveId);
    }
    void get().checkForUpdates({ silent: true });
  },
  toast: EMPTY_TOAST,
  dismissToast: () => {
    clearToastTimer();
    set({ toast: EMPTY_TOAST });
  },
}));

onHostKeyChange((serverId, change) => {
  useAppStore.setState((state) => ({
    hostKeyChanges: { ...state.hostKeyChanges, [serverId]: change },
  }));
});
