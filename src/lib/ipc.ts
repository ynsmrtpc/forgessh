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
  SystemdAction,
  SystemdOverview,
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
  if (!isTauriRuntime()) {
    return {
      id: input.id ?? `srv-${Date.now()}`,
      name: input.name,
      host: input.host,
      port: input.port,
      username: input.username,
      authKind: input.authKind,
      osLabel: "Ubuntu 24.04 LTS",
      arch: "x86_64",
      ramTotalMb: 4096,
      swapTotalMb: 1024,
      connected: true,
    };
  }
  return invoke<ServerProfile>("save_server", { input });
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
  config: HardeningConfig
): Promise<string[]> {
  if (!isTauriRuntime()) return [];
  return invoke<string[]>("generate_hardening_steps", { config });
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
