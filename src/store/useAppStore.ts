import { create } from "zustand";
import { BUILT_IN_PROFILES } from "../lib/fallbackData";
import {
  applyLocaleAttribute,
  detectSystemLocale,
  translate,
} from "../lib/i18n";
import {
  ipcDeleteServer,
  ipcDiscoverServer,
  ipcExecuteQueuePlan,
  ipcGetMockMode,
  ipcListenInstallLogs,
  ipcListServers,
  ipcLoadRecipes,
  ipcSaveServer,
  ipcSetMockMode,
  isTauriRuntime,
} from "../lib/ipc";
import type {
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

const TOAST_DURATION_MS = 4500;
const MAX_TERMINAL_LOG_LINES = 50;

const initialLocale = detectSystemLocale();
if (typeof document !== "undefined") {
  document.documentElement.lang = initialLocale;
}

let toastTimer: ReturnType<typeof setTimeout> | null = null;

function applyThemeAttribute(theme: ThemeMode): void {
  if (typeof document !== "undefined") {
    document.documentElement.setAttribute("data-theme", theme);
  }
}

function clearToastTimer(): void {
  if (toastTimer !== null) {
    clearTimeout(toastTimer);
    toastTimer = null;
  }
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
  scanningServerId: string | null;
  refreshInventory: (serverId?: string) => Promise<ServerInventory | null>;
  recipes: RecipeSpec[];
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
  terminalLogBuffer: string[];
  appendTerminalLog: (line: string) => void;
  bootstrap: () => Promise<void>;
  toast: QueueToastState;
  dismissToast: () => void;
}

export const useAppStore = create<AppState>((set, get) => ({
  theme: "atolye",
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
      return {
        servers: nextServers,
        activeServerId: saved.id,
      };
    });
    return saved;
  },
  deleteServer: async (serverId) => {
    await ipcDeleteServer(serverId);
    set((state) => {
      const nextServers = state.servers.filter((s) => s.id !== serverId);
      const { [serverId]: _removed, ...restInventories } = state.inventories;
      const nextActiveId =
        state.activeServerId === serverId
          ? (nextServers[0]?.id ?? "")
          : state.activeServerId;
      return {
        servers: nextServers,
        inventories: restInventories,
        activeServerId: nextActiveId,
      };
    });
  },
  inventories: {},
  scanningServerId: null,
  refreshInventory: async (serverId) => {
    const targetId = serverId ?? get().activeServerId;
    if (!targetId || !isTauriRuntime()) return null;

    set({ scanningServerId: targetId });
    try {
      const inv = await ipcDiscoverServer(targetId);
      if (inv) {
        set((state) => ({
          inventories: { ...state.inventories, [targetId]: inv },
          servers: state.servers.map((s) =>
            s.id === targetId
              ? {
                  ...s,
                  osLabel: inv.osPrettyName,
                  arch: inv.arch,
                  ramTotalMb: inv.ramTotalMb,
                  swapTotalMb: inv.swapTotalMb,
                  connected: true,
                }
              : s
          ),
        }));
      }
      return inv;
    } finally {
      if (get().scanningServerId === targetId) {
        set({ scanningServerId: null });
      }
    }
  },
  recipes: [],
  loadRecipes: async () => {
    if (!isTauriRuntime()) {
      set({ recipes: [] });
      return [];
    }
    const loaded = await ipcLoadRecipes();
    set({ recipes: loaded });
    return loaded;
  },
  profiles: BUILT_IN_PROFILES,
  addStackProfile: (profile) =>
    set((state) => {
      const exists = state.profiles.some((p) => p.id === profile.id);
      return {
        profiles: exists
          ? state.profiles.map((p) => (p.id === profile.id ? profile : p))
          : [...state.profiles, profile],
      };
    }),
  deleteStackProfile: (id) =>
    set((state) => ({
      profiles: state.profiles.filter((p) => p.id !== id),
    })),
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

    const pushLog = (event: InstallLogEvent) => {
      set((state) => ({
        installLogs: [...state.installLogs, event],
      }));
      get().appendTerminalLog(
        `[${event.level.toUpperCase()}] ${event.itemName}: ${event.line}`
      );
    };

    set({ isExecutingQueue: true, installLogs: [] });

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
    } finally {
      if (unlisten) {
        unlisten();
      }
      set({ isExecutingQueue: false });
    }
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
  bootstrap: async () => {
    if (!isTauriRuntime()) {
      return;
    }
    const [mockMode, loadedServers, loadedRecipes] = await Promise.all([
      ipcGetMockMode(),
      ipcListServers(),
      ipcLoadRecipes(),
    ]);
    const currentActive = get().activeServerId;
    const nextActiveId = loadedServers.some((s) => s.id === currentActive)
      ? currentActive
      : (loadedServers[0]?.id ?? "");
    set({
      mockMode,
      servers: loadedServers,
      recipes: loadedRecipes,
      activeServerId: nextActiveId,
    });
    if (nextActiveId) {
      await get().refreshInventory(nextActiveId);
    }
  },
  toast: EMPTY_TOAST,
  dismissToast: () => {
    clearToastTimer();
    set({ toast: EMPTY_TOAST });
  },
}));
