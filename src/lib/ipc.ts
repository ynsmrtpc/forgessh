import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import type {
  AiDoctorDiagnosis,
  AiDoctorRequest,
  AppUpdateCheck,
  AppUpdateInstallResult,
  AppUpdateProgressEvent,
  CronJobInput,
  CronOverview,
  DockerContainerAction,
  DockerOverview,
  DockerRunRequest,
  DryRunPlan,
  HardeningConfig,
  InstallLogEvent,
  QueueItem,
  RecipeSpec,
  RemoteDirListing,
  RemoteFileContent,
  ServerInventory,
  ServerProfile,
  ServerType,
  SystemdAction,
  SystemdOverview,
  TermuxActionResult,
  TermuxDeviceStatus,
  TermuxServiceAction,
  TermuxServiceLogResult,
  TermuxServicesResponse,
  VaultServerInput,
} from "./types";

export function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

export async function ipcPingBackend(): Promise<string> {
  if (!isTauriRuntime()) return "web-preview";
  return invoke<string>("ping_backend");
}

export async function ipcGetMockMode(): Promise<boolean> {
  if (!isTauriRuntime()) return true;
  return invoke<boolean>("get_mock_mode");
}

export async function ipcSetMockMode(enabled: boolean): Promise<boolean> {
  if (!isTauriRuntime()) return enabled;
  return invoke<boolean>("set_mock_mode", { enabled });
}

export async function ipcListServers(): Promise<ServerProfile[]> {
  if (!isTauriRuntime()) return [];
  return invoke<ServerProfile[]>("list_servers");
}

export async function ipcSaveServer(input: VaultServerInput): Promise<ServerProfile> {
  const serverType: ServerType = input.serverType ?? "auto";
  const isTermux = serverType === "termux";
  if (!isTauriRuntime()) {
    return {
      id: input.id ?? `srv-${Date.now()}`,
      name: input.name,
      host: input.host,
      port: input.port,
      username: input.username,
      authKind: input.authKind,
      serverType,
      isTermux,
      osLabel: isTermux ? "Termux (Android)" : "Ubuntu 24.04 LTS",
      arch: isTermux ? "aarch64" : "x86_64",
      ramTotalMb: isTermux ? 6144 : 4096,
      swapTotalMb: isTermux ? 0 : 1024,
      connected: true,
    };
  }
  return invoke<ServerProfile>("save_server", {
    input: {
      ...input,
      serverType,
    },
  });
}

export async function ipcDeleteServer(serverId: string): Promise<void> {
  if (!isTauriRuntime()) return;
  return invoke<void>("delete_server", { serverId });
}

export async function ipcDiscoverServer(serverId: string): Promise<ServerInventory | null> {
  if (!isTauriRuntime()) return null;
  return invoke<ServerInventory>("discover_server", { serverId });
}

export async function ipcLoadRecipes(): Promise<RecipeSpec[]> {
  if (!isTauriRuntime()) return [];
  return invoke<RecipeSpec[]>("load_recipes");
}

export async function ipcBuildDryRunPlan(
  serverId: string,
  items: QueueItem[]
): Promise<DryRunPlan | null> {
  if (!isTauriRuntime()) return null;
  return invoke<DryRunPlan>("build_dry_run_plan", {
    serverId,
    items: items.map((i) => ({
      id: i.id,
      recipeId: i.recipeId,
      name: i.name,
      ports: i.ports,
      portOverrides: i.portOverrides ?? {},
      customSteps: i.customSteps ?? null,
      injectedBySystem: Boolean(i.injectedBySystem),
      reason: i.reason ?? null,
    })),
  });
}

export async function ipcExecuteQueuePlan(
  serverId: string,
  items: QueueItem[]
): Promise<ServerInventory | null> {
  if (!isTauriRuntime()) return null;
  return invoke<ServerInventory>("execute_queue_plan", {
    serverId,
    items: items.map((i) => ({
      id: i.id,
      recipeId: i.recipeId,
      name: i.name,
      ports: i.ports,
      portOverrides: i.portOverrides ?? {},
      customSteps: i.customSteps ?? null,
      injectedBySystem: Boolean(i.injectedBySystem),
      reason: i.reason ?? null,
    })),
  });
}

export async function ipcListenInstallLogs(
  handler: (event: InstallLogEvent) => void
): Promise<UnlistenFn> {
  if (!isTauriRuntime()) return () => {};
  return listen<InstallLogEvent>("install-log", (e) => handler(e.payload));
}

export async function ipcGenerateHardeningSteps(
  config: HardeningConfig,
  options?: { serverId?: string; serverType?: ServerType }
): Promise<string[]> {
  if (!isTauriRuntime()) return [];
  const payload: Record<string, unknown> = { config };
  if (options?.serverId) payload.serverId = options.serverId;
  if (options?.serverType) payload.serverType = options.serverType;
  return invoke<string[]>("generate_hardening_steps", payload);
}

export async function ipcAnalyzeLogs(
  request: AiDoctorRequest
): Promise<AiDoctorDiagnosis> {
  return invoke<AiDoctorDiagnosis>("analyze_logs", { request });
}

export async function ipcPtyOpen(serverId: string, cols: number, rows: number): Promise<string> {
  if (!isTauriRuntime()) return `mock-pty-${serverId}`;
  return invoke<string>("pty_open", { serverId, cols, rows });
}

export async function ipcPtyWrite(sessionId: string, data: string): Promise<void> {
  if (!isTauriRuntime()) return;
  return invoke<void>("pty_write", { sessionId, data });
}

export async function ipcPtyResize(sessionId: string, cols: number, rows: number): Promise<void> {
  if (!isTauriRuntime()) return;
  return invoke<void>("pty_resize", { sessionId, cols, rows });
}

export async function ipcPtyClose(sessionId: string): Promise<void> {
  if (!isTauriRuntime()) return;
  return invoke<void>("pty_close", { sessionId });
}

export async function ipcListenPtyOutput(
  handler: (payload: { sessionId: string; data: string }) => void
): Promise<UnlistenFn> {
  if (!isTauriRuntime()) return () => {};
  return listen<{ sessionId: string; data: string }>("pty-output", (e) => handler(e.payload));
}

export async function ipcDockerList(serverId: string): Promise<DockerOverview> {
  return invoke<DockerOverview>("docker_list", { serverId });
}

export async function ipcDockerAction(
  serverId: string,
  containerId: string,
  action: DockerContainerAction
): Promise<string> {
  return invoke<string>("docker_action", { serverId, containerId, action });
}

export async function ipcDockerLogs(
  serverId: string,
  containerId: string,
  tail = 120
): Promise<string> {
  return invoke<string>("docker_logs", { serverId, containerId, tail });
}

export async function ipcDockerRun(
  serverId: string,
  request: DockerRunRequest
): Promise<string> {
  return invoke<string>("docker_run", { serverId, request });
}

export async function ipcCronList(serverId: string): Promise<CronOverview> {
  return invoke<CronOverview>("cron_list", { serverId });
}

export async function ipcCronSave(
  serverId: string,
  lineIndex: number | null,
  input: CronJobInput
): Promise<CronOverview> {
  return invoke<CronOverview>("cron_save", { serverId, lineIndex, input });
}

export async function ipcCronToggle(
  serverId: string,
  lineIndex: number
): Promise<CronOverview> {
  return invoke<CronOverview>("cron_toggle", { serverId, lineIndex });
}

export async function ipcCronDelete(
  serverId: string,
  lineIndex: number
): Promise<CronOverview> {
  return invoke<CronOverview>("cron_delete", { serverId, lineIndex });
}

export async function ipcSystemdList(serverId: string): Promise<SystemdOverview> {
  return invoke<SystemdOverview>("systemd_list", { serverId });
}

export async function ipcSystemdAction(
  serverId: string,
  unit: string,
  action: SystemdAction
): Promise<string> {
  return invoke<string>("systemd_action", { serverId, unit, action });
}

export async function ipcSystemdLogs(
  serverId: string,
  unit: string,
  lines = 120
): Promise<string> {
  return invoke<string>("systemd_logs", { serverId, unit, lines });
}

export async function ipcFilesList(
  serverId: string,
  path: string
): Promise<RemoteDirListing> {
  return invoke<RemoteDirListing>("files_list", { serverId, path });
}

export async function ipcFilesRead(
  serverId: string,
  path: string
): Promise<RemoteFileContent> {
  return invoke<RemoteFileContent>("files_read", { serverId, path });
}

export async function ipcFilesWrite(
  serverId: string,
  path: string,
  content: string,
  createBackup = true
): Promise<string> {
  return invoke<string>("files_write", { serverId, path, content, createBackup });
}

export async function ipcFilesMkdir(
  serverId: string,
  path: string
): Promise<void> {
  return invoke<void>("files_mkdir", { serverId, path });
}

export async function ipcFilesDelete(
  serverId: string,
  path: string
): Promise<void> {
  return invoke<void>("files_delete", { serverId, path });
}

export async function ipcGetAppVersion(): Promise<string> {
  if (!isTauriRuntime()) return "0.1.1";
  return invoke<string>("get_app_version");
}

export async function ipcCheckAppUpdate(): Promise<AppUpdateCheck> {
  if (!isTauriRuntime()) {
    return {
      currentVersion: "0.1.1",
      latestVersion: "0.1.1",
      updateAvailable: false,
      releaseName: "Web Preview",
      releaseNotes: "",
      publishedAt: null,
      releaseUrl: "https://github.com/ynsmrtpc/forgessh/releases",
      assetName: null,
      assetDownloadUrl: null,
      assetSizeBytes: null,
      platform: "web-preview",
      canAutoInstall: false,
    };
  }
  return invoke<AppUpdateCheck>("check_app_update");
}

export async function ipcDownloadAndInstallUpdate(
  downloadUrl: string,
  assetName: string
): Promise<AppUpdateInstallResult> {
  if (!isTauriRuntime()) {
    throw new Error("Uygulama içi güncelleme yalnızca masaüstü uygulamasında desteklenir.");
  }
  return invoke<AppUpdateInstallResult>("download_and_install_update", {
    downloadUrl,
    assetName,
  });
}

export async function ipcListenAppUpdateProgress(
  handler: (event: AppUpdateProgressEvent) => void
): Promise<UnlistenFn> {
  if (!isTauriRuntime()) return () => {};
  return listen<AppUpdateProgressEvent>("app-update-progress", (e) =>
    handler(e.payload)
  );
}

const PREVIEW_TERMUX_STATUS: TermuxDeviceStatus = {
  isTermux: true,
  termuxVersion: "0.118.1",
  prefixDir: "/data/data/com.termux/files/usr",
  homeDir: "/data/data/com.termux/files/home",
  androidVersion: "13",
  deviceModel: "POCO M3 Pro 5G (Önizleme)",
  battery: {
    percentage: 84,
    status: "CHARGING",
    plugged: "PLUGGED_AC",
    health: "GOOD",
    temperature: 31.4,
    voltage: 4180,
    current: 620,
    ageSeconds: 18,
  },
  wifi: {
    ip: "192.168.1.42",
    ssid: "ATOLYE-5G",
    rssi: -52,
    linkSpeedMbps: 433,
    frequencyMhz: 5180,
    ageSeconds: 18,
  },
  termuxApiAvailable: true,
  termuxServicesAvailable: true,
  storageLinked: true,
  panelDetected: true,
  wakeLockLikelyActive: true,
  note: "Web önizleme verisi gösteriliyor; gerçek cihaz verisi masaüstü SSH oturumunda alınır.",
};

let previewWakeLock = true;
let previewTermuxServices: TermuxServicesResponse = {
  installed: true,
  svDir: "/data/data/com.termux/files/usr/var/service",
  services: [
    { name: "sshd", state: "run", pid: 14122, sinceSeconds: 86420, autostart: true, hasLog: true },
    { name: "nginx", state: "run", pid: 14805, sinceSeconds: 43120, autostart: true, hasLog: true },
    { name: "php-fpm", state: "run", pid: 14830, sinceSeconds: 43115, autostart: true, hasLog: true },
    { name: "mysqld", state: "down", pid: null, sinceSeconds: 3200, autostart: false, hasLog: true },
    { name: "ttyd", state: "run", pid: 15102, sinceSeconds: 9540, autostart: true, hasLog: true },
    { name: "durum", state: "run", pid: 15210, sinceSeconds: 1200, autostart: true, hasLog: true },
  ],
};

export async function ipcTermuxGetStatus(serverId: string): Promise<TermuxDeviceStatus> {
  if (!isTauriRuntime()) {
    return {
      ...PREVIEW_TERMUX_STATUS,
      wakeLockLikelyActive: previewWakeLock,
    };
  }
  return invoke<TermuxDeviceStatus>("termux_get_status", { serverId });
}

export async function ipcTermuxSetWakeLock(
  serverId: string,
  enabled: boolean
): Promise<TermuxActionResult> {
  if (!isTauriRuntime()) {
    previewWakeLock = enabled;
    return {
      ok: true,
      output: enabled
        ? "termux-wake-lock etkinleştirildi (önizleme)."
        : "termux-wake-unlock çalıştırıldı (önizleme).",
    };
  }
  return invoke<TermuxActionResult>("termux_set_wake_lock", {
    serverId,
    enabled,
  });
}

export async function ipcTermuxListServices(
  serverId: string
): Promise<TermuxServicesResponse> {
  if (!isTauriRuntime()) {
    return previewTermuxServices;
  }
  return invoke<TermuxServicesResponse>("termux_list_services", { serverId });
}

export async function ipcTermuxServiceAction(
  serverId: string,
  name: string,
  action: TermuxServiceAction
): Promise<TermuxActionResult> {
  if (!isTauriRuntime()) {
    previewTermuxServices = {
      ...previewTermuxServices,
      services: previewTermuxServices.services.map((svc) => {
        if (svc.name !== name) return svc;
        if (action === "start" || action === "restart") {
          return { ...svc, state: "run", pid: svc.pid ?? 19000, sinceSeconds: 1 };
        }
        if (action === "stop") {
          return { ...svc, state: "down", pid: null, sinceSeconds: 1 };
        }
        if (action === "enable") {
          return { ...svc, autostart: true };
        }
        if (action === "disable") {
          return { ...svc, autostart: false };
        }
        return svc;
      }),
    };
    return {
      ok: true,
      output: `sv ${action} ${name} tamamlandı (önizleme).`,
    };
  }
  return invoke<TermuxActionResult>("termux_service_action", {
    serverId,
    name,
    action,
  });
}

export async function ipcTermuxServiceLogs(
  serverId: string,
  name: string,
  lines = 200
): Promise<TermuxServiceLogResult> {
  if (!isTauriRuntime()) {
    const path = `/data/data/com.termux/files/usr/var/log/sv/${name}/current`;
    return {
      ok: true,
      path,
      text: [
        `2026-12-19_13:40:12.01234 [runit] ${name} starting in $PREFIX/var/service/${name}`,
        `2026-12-19_13:40:12.24810 [${name}] listening ready (preview log tail)`,
        `2026-12-19_13:51:04.88120 [${name}] heartbeat ok · lines=${lines}`,
      ].join("\n"),
    };
  }
  return invoke<TermuxServiceLogResult>("termux_service_logs", {
    serverId,
    name,
    lines,
  });
}
