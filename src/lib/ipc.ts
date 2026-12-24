import { invoke as tauriInvoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { parseHostKeyChange, type HostKeyChange } from "./hostKey";
import { getCurrentLocale, tr, trBackend } from "./tr";
import type {
  AaPanelCredentialsInput,
  AaPanelInfo,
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
  Pm2Action,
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
  UpdateStatus,
  VaultServerInput,
  VaultStatus,
  WebActionResult,
  WebDbCreateInput,
  WebProviderKind,
  WebSiteConfigResult,
  WebSiteCreateInput,
  WebStackOverview,
} from "./types";

type HostKeyChangeHandler = (serverId: string, change: HostKeyChange) => void;

let hostKeyChangeHandler: HostKeyChangeHandler | null = null;

/** Herhangi bir sayfadaki bağlantı, sunucu anahtarı değiştiği için reddedildiğinde çağrılır. */
export function onHostKeyChange(handler: HostKeyChangeHandler): void {
  hostKeyChangeHandler = handler;
}

/** Arka uçtan gelen kayıtlarda uygulamanın kendi yazdığı metinlerin bulunduğu alanlar. */
const MESSAGE_FIELDS = new Set([
  "loadError",
  "message",
  "note",
  "notes",
  "osLabel",
  "osPrettyName",
  "output",
  "providerLabel",
  "rootCause",
  "summary",
  "warning",
]);

/** Bundan uzun metin komut çıktısı ya da dosya içeriğidir; çeviri aranmaz. */
const MAX_MESSAGE_LENGTH = 1000;

function translateMessages(value: unknown, isMessage: boolean): unknown {
  if (typeof value === "string") {
    return isMessage && value.length <= MAX_MESSAGE_LENGTH ? trBackend(value) : value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => translateMessages(item, isMessage));
  }
  if (value !== null && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [
        key,
        translateMessages(item, MESSAGE_FIELDS.has(key)),
      ])
    );
  }
  return value;
}

/** Tauri komut hataları düz metin gelir; sayfalar gerçek nedeni gösterebilsin diye Error'a çevrilir. */
async function invoke<T>(
  command: string,
  args?: Record<string, unknown>
): Promise<T> {
  try {
    const result = await tauriInvoke<T>(command, args);
    if (getCurrentLocale() === "tr") return result;
    // Düz metin dönen komutlar (dosya kaydı, konteyner işlemi) iletinin kendisini döndürür.
    return translateMessages(result, typeof result === "string") as T;
  } catch (err) {
    const error = err instanceof Error ? err : new Error(String(err));
    const input = args?.input as { serverId?: unknown } | undefined;
    const serverId = args?.serverId ?? input?.serverId;
    const change = parseHostKeyChange(error.message);
    if (change && typeof serverId === "string") {
      hostKeyChangeHandler?.(serverId, change);
    }
    throw new Error(trBackend(error.message));
  }
}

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

export async function ipcTrustHostKey(
  serverId: string,
  fingerprint: string
): Promise<void> {
  if (!isTauriRuntime()) return;
  return invoke<void>("trust_host_key", { serverId, fingerprint });
}

export async function ipcDiscoverServer(serverId: string): Promise<ServerInventory | null> {
  if (!isTauriRuntime()) return null;
  return invoke<ServerInventory>("discover_server", { serverId });
}

export async function ipcLoadRecipes(): Promise<RecipeSpec[]> {
  if (!isTauriRuntime()) return [];
  return invoke<RecipeSpec[]>("load_recipes");
}

function toQueuePlanItem(i: QueueItem) {
  return {
    id: i.id,
    recipeId: i.recipeId,
    name: i.name,
    ports: i.ports,
    portOverrides: i.portOverrides ?? {},
    customSteps: i.customSteps ?? null,
    injectedBySystem: Boolean(i.injectedBySystem),
    reason: i.reason ?? null,
    sshPortAfter: i.sshPortAfter ?? null,
  };
}

export async function ipcBuildDryRunPlan(
  serverId: string,
  items: QueueItem[]
): Promise<DryRunPlan | null> {
  if (!isTauriRuntime()) return null;
  return invoke<DryRunPlan>("build_dry_run_plan", {
    serverId,
    items: items.map(toQueuePlanItem),
  });
}

export async function ipcExecuteQueuePlan(
  serverId: string,
  items: QueueItem[]
): Promise<ServerInventory | null> {
  if (!isTauriRuntime()) return null;
  return invoke<ServerInventory>("execute_queue_plan", {
    serverId,
    items: items.map(toQueuePlanItem),
  });
}

export async function ipcCancelQueue(force: boolean): Promise<void> {
  if (!isTauriRuntime()) return;
  return invoke<void>("cancel_queue", { force });
}

export async function ipcVaultStatus(): Promise<VaultStatus | null> {
  if (!isTauriRuntime()) return null;
  return invoke<VaultStatus>("vault_status");
}

export async function ipcGetUpdateStatus(
  serverId: string,
  refresh: boolean
): Promise<UpdateStatus> {
  return invoke<UpdateStatus>("get_update_status", { serverId, refresh });
}

export async function ipcListenInstallLogs(
  handler: (event: InstallLogEvent) => void
): Promise<UnlistenFn> {
  if (!isTauriRuntime()) return () => {};
  return listen<InstallLogEvent>("install-log", (e) =>
    handler({
      ...e.payload,
      itemName: trBackend(e.payload.itemName),
      line: trBackend(e.payload.line),
    })
  );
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
  return invoke<AiDoctorDiagnosis>("analyze_logs", {
    request: { ...request, language: getCurrentLocale() },
  });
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
  if (!isTauriRuntime()) return "0.3.0";
  return invoke<string>("get_app_version");
}

export async function ipcCheckAppUpdate(): Promise<AppUpdateCheck> {
  if (!isTauriRuntime()) {
    return {
      currentVersion: "0.3.0",
      latestVersion: "0.3.0",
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

export async function ipcOpenReleaseUrl(url: string): Promise<void> {
  if (!isTauriRuntime()) {
    window.open(url, "_blank", "noopener,noreferrer");
    return;
  }
  return invoke<void>("open_release_url", { url });
}

export async function ipcDownloadAndInstallUpdate(
  downloadUrl: string,
  assetName: string
): Promise<AppUpdateInstallResult> {
  if (!isTauriRuntime()) {
    throw new Error(tr("Uygulama içi güncelleme yalnızca masaüstü uygulamasında desteklenir."));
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
    handler({ ...e.payload, message: trBackend(e.payload.message) })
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

// ---------- WebStack (aaPanel / Native Linux / Termux) ----------

export interface WebPreviewHint {
  isTermux?: boolean;
  host?: string;
  name?: string;
  aapanelApiConfigured?: boolean;
}

const previewWebStore = new Map<string, WebStackOverview>();

function cloneOverview(overview: WebStackOverview): WebStackOverview {
  return {
    ...overview,
    aapanel: overview.aapanel ? { ...overview.aapanel } : null,
    sites: overview.sites.map((s) => ({ ...s })),
    databases: overview.databases.map((d) => ({ ...d })),
    sslCerts: overview.sslCerts.map((c) => ({ ...c })),
    ftpAccounts: overview.ftpAccounts.map((f) => ({ ...f })),
    pm2Apps: overview.pm2Apps.map((p) => ({ ...p })),
    capabilities: { ...overview.capabilities },
    notes: [...overview.notes],
  };
}

function createPreviewWebOverview(
  serverId: string,
  hint?: WebPreviewHint
): WebStackOverview {
  const probe = `${serverId} ${hint?.host ?? ""} ${hint?.name ?? ""}`.toLowerCase();
  const mode: WebProviderKind =
    hint?.isTermux || probe.includes("termux")
      ? "termux"
      : probe.includes("aapanel") || probe.includes("panel")
        ? "aapanel"
        : "native_linux";

  if (mode === "termux") {
    return {
      provider: "termux",
      accessMode: "ssh_native",
      providerLabel: "Termux Web (Nginx + MariaDB + PM2)",
      aapanel: null,
      webServer: "nginx/1.26.2",
      dbEngine: "mariadb",
      pm2Installed: true,
      sites: [
        {
          id: "tx-durum",
          name: "durum-paneli",
          domain: null,
          port: 8081,
          siteType: "static",
          rootPath: "/data/data/com.termux/files/home/sites/durum-paneli",
          proxyTarget: null,
          enabled: true,
          phpVersion: null,
          sslEnabled: false,
          sslDaysLeft: null,
          source: "termux",
        },
        {
          id: "tx-api",
          name: "ev-api-proxy",
          domain: null,
          port: 8082,
          siteType: "proxy",
          rootPath: null,
          proxyTarget: "http://127.0.0.1:3000",
          enabled: true,
          phpVersion: null,
          sslEnabled: false,
          sslDaysLeft: null,
          source: "termux",
        },
      ],
      databases: [
        {
          name: "termux_app",
          engine: "mariadb",
          username: "termux_user",
          host: "localhost",
          sizeBytes: 12_450_000,
          tableCount: 14,
          source: "termux",
        },
      ],
      sslCerts: [],
      ftpAccounts: [],
      pm2Apps: [
        {
          name: "ev-api",
          pmId: 0,
          status: "online",
          pid: 16420,
          memoryBytes: 68_157_440,
          cpuPercent: 1.4,
          uptimeSeconds: 18420,
          restarts: 1,
        },
        {
          name: "sensor-worker",
          pmId: 1,
          status: "stopped",
          pid: null,
          memoryBytes: 0,
          cpuPercent: 0,
          uptimeSeconds: 0,
          restarts: 3,
        },
      ],
      capabilities: {
        canCreateSite: true,
        canToggleSite: true,
        canDeleteSite: true,
        canReadSiteConfig: true,
        canCreateDb: true,
        canDeleteDb: true,
        canBackupDb: true,
        canRenewSsl: false,
        canManageFtp: false,
        canManagePm2: true,
      },
      notes: [
        "Önizleme modu: Termux üzerinde rootsuz portlar 1024+ (öneri: 8081+) kullanılır.",
        "Yedekler ~/backups altına .sql.gz olarak kaydedilir.",
      ],
    };
  }

  if (mode === "aapanel") {
    const apiConfigured = Boolean(hint?.aapanelApiConfigured);
    return {
      provider: "aapanel",
      accessMode: apiConfigured ? "aapanel_api" : "ssh_readonly",
      providerLabel: apiConfigured
        ? "aaPanel (SSH Tünel + Open API)"
        : "aaPanel (Salt-Okunur SSH)",
      aapanel: {
        detected: true,
        port: 7800,
        useTls: true,
        version: "7.0.14",
        hasEntrancePath: true,
        apiEnabled: true,
        apiKeyConfigured: apiConfigured,
        panelStatus: "running",
        tunnelReady: apiConfigured,
        warning: apiConfigured
          ? null
          : "API anahtarı henüz yerel kasada kayıtlı değil; mevcut veriler default.db üzerinden salt-okunur okundu.",
      },
      webServer: "nginx/1.24.0 (aaPanel)",
      dbEngine: "mariadb",
      pm2Installed: true,
      sites: [
        {
          id: "1",
          name: "atolye.example.com",
          domain: "atolye.example.com",
          port: 443,
          siteType: "php",
          rootPath: "/www/wwwroot/atolye.example.com",
          proxyTarget: null,
          enabled: true,
          phpVersion: "8.2",
          sslEnabled: true,
          sslDaysLeft: 11,
          source: "aapanel",
        },
        {
          id: "2",
          name: "cdn.example.com",
          domain: "cdn.example.com",
          port: 80,
          siteType: "static",
          rootPath: "/www/wwwroot/cdn.example.com",
          proxyTarget: null,
          enabled: true,
          phpVersion: null,
          sslEnabled: true,
          sslDaysLeft: 62,
          source: "aapanel",
        },
      ],
      databases: [
        {
          name: "atolye_wp",
          engine: "mariadb",
          username: "atolye_usr",
          host: "localhost",
          sizeBytes: 84_210_000,
          tableCount: 38,
          source: "aapanel",
        },
      ],
      sslCerts: [
        {
          domain: "atolye.example.com",
          issuer: "Let's Encrypt R11",
          expiresAt: "2026-12-30",
          daysLeft: 11,
          certPath: "/www/server/panel/vhost/cert/atolye.example.com/fullchain.pem",
          source: "aapanel",
        },
        {
          domain: "cdn.example.com",
          issuer: "Let's Encrypt R10",
          expiresAt: "2027-02-19",
          daysLeft: 62,
          certPath: "/www/server/panel/vhost/cert/cdn.example.com/fullchain.pem",
          source: "aapanel",
        },
      ],
      ftpAccounts: [
        {
          name: "atolye_ftp",
          path: "/www/wwwroot/atolye.example.com",
          status: "active",
          source: "aapanel",
        },
      ],
      pm2Apps: [
        {
          name: "panel-worker",
          pmId: 0,
          status: "online",
          pid: 9240,
          memoryBytes: 112_500_000,
          cpuPercent: 0.8,
          uptimeSeconds: 194200,
          restarts: 0,
        },
      ],
      capabilities: {
        canCreateSite: apiConfigured,
        canToggleSite: apiConfigured,
        canDeleteSite: apiConfigured,
        canReadSiteConfig: true,
        canCreateDb: apiConfigured,
        canDeleteDb: apiConfigured,
        canBackupDb: apiConfigured,
        canRenewSsl: apiConfigured,
        canManageFtp: apiConfigured,
        canManagePm2: true,
      },
      notes: [
        "aaPanel dosya yöneticisi güvenlik (CVE) nedeniyle kullanılmaz; dosya işlemleri için Dosya & Konfigürasyon sayfasını kullanın.",
        "Open API bağlantısı yalnızca SSH direct-tcpip loopback tüneli (127.0.0.1) üzerinden açılır.",
      ],
    };
  }

  return {
    provider: "native_linux",
    accessMode: "ssh_native",
    providerLabel: "Native Linux (Nginx + MariaDB + Certbot)",
    aapanel: null,
    webServer: "nginx/1.24.0",
    dbEngine: "mariadb",
    pm2Installed: true,
    sites: [
      {
        id: "api.atolye.local",
        name: "api.atolye.local",
        domain: "api.atolye.local",
        port: 443,
        siteType: "proxy",
        rootPath: null,
        proxyTarget: "http://127.0.0.1:8080",
        enabled: true,
        phpVersion: null,
        sslEnabled: true,
        sslDaysLeft: 48,
        source: "native_linux",
      },
      {
        id: "docs.atolye.local",
        name: "docs.atolye.local",
        domain: "docs.atolye.local",
        port: 80,
        siteType: "static",
        rootPath: "/var/www/docs.atolye.local",
        proxyTarget: null,
        enabled: true,
        phpVersion: null,
        sslEnabled: true,
        sslDaysLeft: 9,
        source: "native_linux",
      },
    ],
    databases: [
      {
        name: "forgessh_prod",
        engine: "mariadb",
        username: "forge_app",
        host: "localhost",
        sizeBytes: 156_800_000,
        tableCount: 42,
        source: "native_linux",
      },
    ],
    sslCerts: [
      {
        domain: "docs.atolye.local",
        issuer: "Let's Encrypt R11",
        expiresAt: "2026-12-28",
        daysLeft: 9,
        certPath: "/etc/letsencrypt/live/docs.atolye.local/fullchain.pem",
        source: "native_linux",
      },
      {
        domain: "api.atolye.local",
        issuer: "Let's Encrypt R11",
        expiresAt: "2027-02-05",
        daysLeft: 48,
        certPath: "/etc/letsencrypt/live/api.atolye.local/fullchain.pem",
        source: "native_linux",
      },
    ],
    ftpAccounts: [],
    pm2Apps: [
      {
        name: "forge-api",
        pmId: 0,
        status: "online",
        pid: 4128,
        memoryBytes: 142_000_000,
        cpuPercent: 2.6,
        uptimeSeconds: 345600,
        restarts: 2,
      },
    ],
    capabilities: {
      canCreateSite: true,
      canToggleSite: true,
      canDeleteSite: true,
      canReadSiteConfig: true,
      canCreateDb: true,
      canDeleteDb: true,
      canBackupDb: true,
      canRenewSsl: true,
      canManageFtp: false,
      canManagePm2: true,
    },
    notes: [
      "Önizleme verisi gösteriliyor; gerçek site, veritabanı ve SSL işlemleri Tauri SSH oturumunda çalışır.",
    ],
  };
}

function getOrCreatePreviewWeb(
  serverId: string,
  hint?: WebPreviewHint
): WebStackOverview {
  let existing = previewWebStore.get(serverId);
  if (!existing) {
    existing = createPreviewWebOverview(serverId, hint);
    previewWebStore.set(serverId, existing);
  }
  return existing;
}

function generatePreviewSecret(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
  let out = "";
  for (let i = 0; i < 16; i += 1) {
    out += alphabet[Math.floor(Math.random() * alphabet.length)];
  }
  return out;
}

export async function ipcWebGetOverview(
  serverId: string,
  previewHint?: WebPreviewHint
): Promise<WebStackOverview> {
  if (!isTauriRuntime()) {
    return cloneOverview(getOrCreatePreviewWeb(serverId, previewHint));
  }
  return invoke<WebStackOverview>("web_get_overview", { serverId });
}

export async function ipcWebSaveAaPanelConfig(
  input: AaPanelCredentialsInput
): Promise<AaPanelInfo> {
  if (!isTauriRuntime()) {
    const overview = getOrCreatePreviewWeb(input.serverId, {
      host: "aapanel",
      aapanelApiConfigured: true,
    });
    const info: AaPanelInfo = {
      detected: true,
      port: input.port ?? overview.aapanel?.port ?? 7800,
      useTls: input.useTls ?? overview.aapanel?.useTls ?? true,
      version: overview.aapanel?.version ?? "7.0.14",
      hasEntrancePath: overview.aapanel?.hasEntrancePath ?? true,
      apiEnabled: true,
      apiKeyConfigured: true,
      panelStatus: "running",
      tunnelReady: true,
      warning: null,
    };
    overview.aapanel = info;
    overview.accessMode = "aapanel_api";
    overview.providerLabel = "aaPanel (SSH Tünel + Open API)";
    overview.capabilities = {
      ...overview.capabilities,
      canCreateSite: true,
      canToggleSite: true,
      canDeleteSite: true,
      canCreateDb: true,
      canDeleteDb: true,
      canBackupDb: true,
      canRenewSsl: true,
      canManageFtp: true,
    };
    return { ...info };
  }
  return invoke<AaPanelInfo>("web_save_aapanel_config", { input });
}

export async function ipcWebClearAaPanelConfig(
  serverId: string
): Promise<AaPanelInfo> {
  if (!isTauriRuntime()) {
    const overview = getOrCreatePreviewWeb(serverId, { host: "aapanel" });
    const info: AaPanelInfo = {
      detected: true,
      port: overview.aapanel?.port ?? 7800,
      useTls: overview.aapanel?.useTls ?? true,
      version: overview.aapanel?.version ?? "7.0.14",
      hasEntrancePath: overview.aapanel?.hasEntrancePath ?? true,
      apiEnabled: true,
      apiKeyConfigured: false,
      panelStatus: "running",
      tunnelReady: false,
      warning: "API anahtarı yerel kasadan silindi; salt-okunur SSH moduna geçildi.",
    };
    overview.aapanel = info;
    overview.accessMode = "ssh_readonly";
    overview.providerLabel = "aaPanel (Salt-Okunur SSH)";
    overview.capabilities = {
      ...overview.capabilities,
      canCreateSite: false,
      canToggleSite: false,
      canDeleteSite: false,
      canCreateDb: false,
      canDeleteDb: false,
      canBackupDb: false,
      canRenewSsl: false,
      canManageFtp: false,
    };
    return { ...info };
  }
  return invoke<AaPanelInfo>("web_clear_aapanel_config", { serverId });
}

export async function ipcWebSiteCreate(
  input: WebSiteCreateInput
): Promise<WebActionResult> {
  if (!isTauriRuntime()) {
    const overview = getOrCreatePreviewWeb(input.serverId);
    const id = `site-${Date.now()}`;
    const port =
      input.port ??
      (overview.provider === "termux"
        ? 8081 + overview.sites.length
        : 80);
    const rootPath =
      input.siteType === "proxy"
        ? null
        : input.rootPath?.trim() ||
          (overview.provider === "termux"
            ? `/data/data/com.termux/files/home/sites/${input.name}`
            : `/var/www/${input.name}`);
    overview.sites.push({
      id,
      name: input.name,
      domain: input.domain?.trim() || null,
      port,
      siteType: input.siteType,
      rootPath,
      proxyTarget: input.siteType === "proxy" ? input.proxyTarget?.trim() || null : null,
      enabled: true,
      phpVersion: input.siteType === "php" ? input.phpVersion?.trim() || "8.2" : null,
      sslEnabled: false,
      sslDaysLeft: null,
      source: overview.provider,
    });
    return {
      ok: true,
      message: `${input.name} sitesi oluşturuldu (önizleme).`,
      output: `nginx -t: syntax is ok`,
      backupPath: null,
      generatedPassword: null,
    };
  }
  return invoke<WebActionResult>("web_site_create", { input });
}

export async function ipcWebSiteToggle(
  serverId: string,
  id: string,
  enabled: boolean
): Promise<WebActionResult> {
  if (!isTauriRuntime()) {
    const overview = getOrCreatePreviewWeb(serverId);
    overview.sites = overview.sites.map((s) =>
      s.id === id ? { ...s, enabled } : s
    );
    return {
      ok: true,
      message: enabled
        ? "Site etkinleştirildi (önizleme)."
        : "Site devre dışı bırakıldı (önizleme).",
      output: null,
      backupPath: null,
      generatedPassword: null,
    };
  }
  return invoke<WebActionResult>("web_site_toggle", { serverId, id, enabled });
}

export async function ipcWebSiteDelete(
  serverId: string,
  id: string,
  deleteFiles: boolean
): Promise<WebActionResult> {
  if (!isTauriRuntime()) {
    const overview = getOrCreatePreviewWeb(serverId);
    overview.sites = overview.sites.filter((s) => s.id !== id);
    return {
      ok: true,
      message: deleteFiles
        ? "Site ve dosyaları silindi (önizleme)."
        : "Site yapılandırması silindi (önizleme).",
      output: null,
      backupPath: null,
      generatedPassword: null,
    };
  }
  return invoke<WebActionResult>("web_site_delete", {
    serverId,
    id,
    deleteFiles,
  });
}

export async function ipcWebSiteGetConfig(
  serverId: string,
  id: string
): Promise<WebSiteConfigResult> {
  if (!isTauriRuntime()) {
    const overview = getOrCreatePreviewWeb(serverId);
    const site = overview.sites.find((s) => s.id === id);
    const label = site?.domain || site?.name || id;
    const path =
      overview.provider === "aapanel"
        ? `/www/server/panel/vhost/nginx/${label}.conf`
        : overview.provider === "termux"
          ? `/data/data/com.termux/files/usr/etc/nginx/sites-enabled/${label}.conf`
          : `/etc/nginx/sites-available/${label}.conf`;
    const body =
      site?.siteType === "proxy"
        ? `server {\n    listen ${site.port ?? 80};\n    server_name ${label};\n    location / {\n        proxy_pass ${site.proxyTarget ?? "http://127.0.0.1:3000"};\n        proxy_set_header Host $host;\n    }\n}`
        : `server {\n    listen ${site?.port ?? 80};\n    server_name ${label};\n    root ${site?.rootPath ?? `/var/www/${label}`};\n    index index.php index.html;\n}`;
    return { ok: true, path, content: body };
  }
  return invoke<WebSiteConfigResult>("web_site_get_config", { serverId, id });
}

export async function ipcWebDbCreate(
  input: WebDbCreateInput
): Promise<WebActionResult> {
  if (!isTauriRuntime()) {
    const overview = getOrCreatePreviewWeb(input.serverId);
    const username = input.username?.trim() || `${input.name}_u`;
    const generated = input.password?.trim() ? null : generatePreviewSecret();
    overview.databases.push({
      name: input.name,
      engine: overview.dbEngine === "unknown" ? "mariadb" : overview.dbEngine,
      username,
      host: "localhost",
      sizeBytes: 0,
      tableCount: 0,
      source: overview.provider,
    });
    return {
      ok: true,
      message: `${input.name} veritabanı oluşturuldu (önizleme).`,
      output: null,
      backupPath: null,
      generatedPassword: generated,
    };
  }
  return invoke<WebActionResult>("web_db_create", { input });
}

export async function ipcWebDbDelete(
  serverId: string,
  name: string,
  username?: string | null
): Promise<WebActionResult> {
  if (!isTauriRuntime()) {
    const overview = getOrCreatePreviewWeb(serverId);
    overview.databases = overview.databases.filter((d) => d.name !== name);
    return {
      ok: true,
      message: `${name} veritabanı silindi (önizleme).`,
      output: null,
      backupPath: null,
      generatedPassword: null,
    };
  }
  return invoke<WebActionResult>("web_db_delete", {
    serverId,
    name,
    username: username ?? null,
  });
}

export async function ipcWebDbBackup(
  serverId: string,
  name: string
): Promise<WebActionResult> {
  if (!isTauriRuntime()) {
    const overview = getOrCreatePreviewWeb(serverId);
    const ts = new Date()
      .toISOString()
      .slice(0, 19)
      .replaceAll("-", "")
      .replaceAll(":", "")
      .replace("T", "");
    const backupPath =
      overview.provider === "termux"
        ? `/data/data/com.termux/files/home/backups/${name}_${ts}.sql.gz`
        : `/var/backups/forgessh/${name}_${ts}.sql.gz`;
    return {
      ok: true,
      message: `${name} yedeği alındı (önizleme).`,
      output: null,
      backupPath,
      generatedPassword: null,
    };
  }
  return invoke<WebActionResult>("web_db_backup", { serverId, name });
}

export async function ipcWebSslRenew(
  serverId: string,
  domain: string
): Promise<WebActionResult> {
  if (!isTauriRuntime()) {
    const overview = getOrCreatePreviewWeb(serverId);
    overview.sslCerts = overview.sslCerts.map((c) =>
      c.domain === domain ? { ...c, daysLeft: 90, expiresAt: "2027-03-19" } : c
    );
    overview.sites = overview.sites.map((s) =>
      s.domain === domain ? { ...s, sslEnabled: true, sslDaysLeft: 90 } : s
    );
    return {
      ok: true,
      message: `${domain} SSL sertifikası yenilendi (önizleme).`,
      output: "Certificate renewed successfully (90 days remaining).",
      backupPath: null,
      generatedPassword: null,
    };
  }
  return invoke<WebActionResult>("web_ssl_renew", { serverId, domain });
}

export async function ipcWebFtpCreate(
  serverId: string,
  username: string,
  password?: string | null,
  path?: string | null
): Promise<WebActionResult> {
  if (!isTauriRuntime()) {
    const overview = getOrCreatePreviewWeb(serverId);
    const generated = password?.trim() ? null : generatePreviewSecret();
    overview.ftpAccounts.push({
      name: username,
      path: path?.trim() || `/www/wwwroot/${username}`,
      status: "active",
      source: overview.provider,
    });
    return {
      ok: true,
      message: `${username} FTP hesabı oluşturuldu (önizleme).`,
      output: null,
      backupPath: null,
      generatedPassword: generated,
    };
  }
  return invoke<WebActionResult>("web_ftp_create", {
    serverId,
    username,
    password: password ?? null,
    path: path ?? null,
  });
}

export async function ipcWebFtpDelete(
  serverId: string,
  name: string
): Promise<WebActionResult> {
  if (!isTauriRuntime()) {
    const overview = getOrCreatePreviewWeb(serverId);
    overview.ftpAccounts = overview.ftpAccounts.filter((f) => f.name !== name);
    return {
      ok: true,
      message: `${name} FTP hesabı silindi (önizleme).`,
      output: null,
      backupPath: null,
      generatedPassword: null,
    };
  }
  return invoke<WebActionResult>("web_ftp_delete", { serverId, name });
}

export async function ipcWebPm2Action(
  serverId: string,
  name: string,
  action: Pm2Action
): Promise<WebActionResult> {
  if (!isTauriRuntime()) {
    const overview = getOrCreatePreviewWeb(serverId);
    if (action === "delete") {
      overview.pm2Apps = overview.pm2Apps.filter((a) => a.name !== name);
    } else {
      overview.pm2Apps = overview.pm2Apps.map((a) => {
        if (a.name !== name) return a;
        if (action === "stop") {
          return { ...a, status: "stopped", pid: null, cpuPercent: 0, memoryBytes: 0, uptimeSeconds: 0 };
        }
        return {
          ...a,
          status: "online",
          pid: a.pid ?? 18240,
          memoryBytes: a.memoryBytes && a.memoryBytes > 0 ? a.memoryBytes : 64_000_000,
          cpuPercent: a.cpuPercent ?? 0.5,
          uptimeSeconds: action === "restart" ? 1 : a.uptimeSeconds ?? 1,
          restarts: (a.restarts ?? 0) + (action === "restart" ? 1 : 0),
        };
      });
    }
    return {
      ok: true,
      message: `pm2 ${action} ${name} tamamlandı (önizleme).`,
      output: null,
      backupPath: null,
      generatedPassword: null,
    };
  }
  return invoke<WebActionResult>("web_pm2_action", { serverId, name, action });
}

export async function ipcWebPm2Logs(
  serverId: string,
  name: string,
  lines = 120
): Promise<WebSiteConfigResult> {
  if (!isTauriRuntime()) {
    return {
      ok: true,
      path: `~/.pm2/logs/${name}-out.log`,
      content: [
        `[PM2][${name}] starting worker process (preview tail, lines=${lines})`,
        `[PM2][${name}] listening on 127.0.0.1:3000`,
        `[PM2][${name}] healthcheck status=ok`,
      ].join("\n"),
    };
  }
  return invoke<WebSiteConfigResult>("web_pm2_logs", {
    serverId,
    name,
    lines,
  });
}
