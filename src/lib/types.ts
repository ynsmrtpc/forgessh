export type ThemeMode = "atolye" | "karbon";

export type Locale = "tr" | "en";

export type PageId =
  | "overview"
  | "catalog"
  | "profiles"
  | "queue"
  | "terminal"
  | "vault"
  | "docker"
  | "cron"
  | "systemd"
  | "files"
  | "settings";

export interface NavItemSpec {
  id: PageId;
  index: string;
  label: string;
  shortTitle: string;
}

export const NAV_ITEMS: readonly NavItemSpec[] = [
  { id: "overview", index: "01", label: "Genel Bakış", shortTitle: "Genel Bakış & Envanter" },
  { id: "catalog", index: "02", label: "Paket Kataloğu", shortTitle: "Paket Kataloğu" },
  { id: "profiles", index: "03", label: "Yığın Profilleri", shortTitle: "Yığın Profilleri" },
  { id: "queue", index: "04", label: "Kurulum Kuyruğu", shortTitle: "Kurulum Kuyruğu" },
  { id: "terminal", index: "05", label: "Canlı Terminal", shortTitle: "Canlı Terminal & Hata Doktoru" },
  { id: "vault", index: "06", label: "Kasa & Zırhlama", shortTitle: "Sunucu Kasası & İlk Gün Zırhlama" },
  { id: "docker", index: "07", label: "Docker Yönetimi", shortTitle: "Docker Konteyner & İmaj Yönetimi" },
  { id: "cron", index: "08", label: "Cron & Zamanlayıcı", shortTitle: "Cron Görevleri & Zamanlayıcı" },
  { id: "systemd", index: "09", label: "Systemd Servisler", shortTitle: "Systemd Servis & Journald Logları" },
  { id: "files", index: "10", label: "Dosya & Konfigürasyon", shortTitle: "Uzak Dosya & Konfigürasyon Editörü" },
  { id: "settings", index: "11", label: "Ayarlar", shortTitle: "Uygulama Ayarları & Güncelleme" },
] as const;

export type SshAuthKind = "key_file" | "password";

export type ServerType = "auto" | "linux" | "termux";

export interface ServerProfile {
  id: string;
  name: string;
  host: string;
  port: number;
  username: string;
  authKind: SshAuthKind;
  serverType?: ServerType;
  isTermux?: boolean;
  osLabel: string;
  arch: "x86_64" | "ARM64" | string;
  ramTotalMb: number;
  swapTotalMb: number;
  connected: boolean;
}

export interface VaultServerInput {
  id?: string;
  name: string;
  host: string;
  port: number;
  username: string;
  authKind: SshAuthKind;
  serverType?: ServerType;
  privateKeyPath?: string;
  password?: string;
}

export interface ListeningPort {
  port: number;
  protocol: "tcp" | "udp" | string;
  process: string;
  bindAddress: string;
}

export interface InstalledSoftware {
  recipeId: string;
  name: string;
  version: string;
  protected: boolean;
}

export interface ServerInventory {
  serverId: string;
  osPrettyName: string;
  kernel: string;
  arch: string;
  cpuCores: number;
  cpuUsagePct: number;
  ramUsedMb: number;
  ramTotalMb: number;
  swapUsedMb: number;
  swapTotalMb: number;
  diskUsedGb: number;
  diskTotalGb: number;
  listeningPorts: ListeningPort[];
  installedSoftware: InstalledSoftware[];
  scannedAtIso: string;
  isTermux?: boolean;
  homeDir?: string | null;
  prefixDir?: string | null;
  portsUnavailable?: boolean;
  androidVersion?: string | null;
  deviceModel?: string | null;
}

export interface RecipeSpec {
  id: string;
  name: string;
  category: string;
  description: string;
  supported_os: string[];
  min_ram_mb: number;
  ports: number[];
  detect_cmd: string;
  install_steps: string[];
  verify_cmd: string;
  rollback_cmd: string;
}

export interface QueueItem {
  id: string;
  recipeId: string;
  name: string;
  ports: number[];
  portOverrides?: Record<number, number>;
  customSteps?: string[];
  injectedBySystem?: boolean;
  reason?: string;
}

export interface PortConflict {
  port: number;
  sourceA: string;
  sourceB: string;
  severity: "err" | "warn" | string;
  suggestedPort: number;
}

export interface DryRunStep {
  itemId: string;
  itemName: string;
  commands: string[];
  ports: number[];
  minRamMb: number;
  injectedBySystem: boolean;
}

export interface DryRunPlan {
  serverId: string;
  steps: DryRunStep[];
  conflicts: PortConflict[];
  totalMinRamMb: number;
  swapRecommended: boolean;
  openPorts: number[];
}

export interface InstallLogEvent {
  serverId: string;
  stepIndex: number;
  totalSteps: number;
  itemName: string;
  level: "info" | "ok" | "warn" | "err" | string;
  line: string;
  timestamp: string;
}

export interface StackProfile {
  id: string;
  name: string;
  description: string;
  recipeIds: string[];
  builtIn?: boolean;
  platform?: "linux" | "termux" | "all";
}

export interface HardeningConfig {
  copySshKey: boolean;
  publicKeyContent?: string;
  disableRootLogin: boolean;
  disablePasswordAuth: boolean;
  customSshPort?: number;
  enableUfw: boolean;
  ufwAllowedPorts: number[];
  enableFail2ban: boolean;
  enableUnattendedUpgrades: boolean;
}

export interface AiDoctorRequest {
  provider: "ollama" | "lmstudio" | "openai" | "anthropic" | string;
  endpoint: string;
  model: string;
  apiKey?: string;
  logTail: string;
  serverOs: string;
}

export interface AiDoctorDiagnosis {
  summary: string;
  rootCause: string;
  suggestedCommand?: string;
  warning: string;
}

export interface QueueToastState {
  visible: boolean;
  message: string;
  itemName: string;
}

export interface DockerContainer {
  id: string;
  name: string;
  image: string;
  state: string;
  status: string;
  ports: string;
  createdAt: string;
}

export interface DockerImage {
  id: string;
  repository: string;
  tag: string;
  size: string;
  createdSince: string;
}

export interface DockerOverview {
  serverId: string;
  dockerInstalled: boolean;
  dockerVersion?: string | null;
  containers: DockerContainer[];
  images: DockerImage[];
  fetchedAtIso: string;
}

export type DockerContainerAction = "start" | "stop" | "restart" | "remove";

export interface DockerRunRequest {
  image: string;
  name?: string;
  ports: string[];
  envVars: string[];
  volumes: string[];
  restartPolicy: string;
  extraArgs?: string;
}

export interface CronJob {
  id: string;
  lineIndex: number;
  schedule: string;
  command: string;
  enabled: boolean;
  source: string;
  comment?: string | null;
}

export interface CronOverview {
  serverId: string;
  userJobs: CronJob[];
  systemJobs: CronJob[];
  fetchedAtIso: string;
}

export interface CronJobInput {
  schedule: string;
  command: string;
  comment?: string;
  enabled: boolean;
}

export interface SystemdService {
  unit: string;
  loadState: string;
  activeState: string;
  subState: string;
  description: string;
}

export interface SystemdOverview {
  serverId: string;
  services: SystemdService[];
  fetchedAtIso: string;
}

export type SystemdAction = "start" | "stop" | "restart" | "reload";

export interface RemoteFileEntry {
  name: string;
  path: string;
  isDir: boolean;
  sizeBytes: number;
  permissions: string;
  modified: string;
}

export interface RemoteDirListing {
  serverId: string;
  path: string;
  entries: RemoteFileEntry[];
}

export interface RemoteFileContent {
  path: string;
  content: string;
  sizeBytes: number;
}

export interface AppUpdateCheck {
  currentVersion: string;
  latestVersion: string;
  updateAvailable: boolean;
  releaseName: string;
  releaseNotes: string;
  publishedAt?: string | null;
  releaseUrl: string;
  assetName?: string | null;
  assetDownloadUrl?: string | null;
  assetSizeBytes?: number | null;
  platform: string;
  canAutoInstall: boolean;
}

export interface AppUpdateProgressEvent {
  stage: "downloading" | "installing" | "restarting" | "done" | "error" | string;
  downloadedBytes: number;
  totalBytes?: number | null;
  percent?: number | null;
  message: string;
}

export interface AppUpdateInstallResult {
  mode: "auto_restart" | "opened_package" | "downloaded_only" | string;
  filePath: string;
  message: string;
  willExit: boolean;
}

export interface TermuxBatteryInfo {
  percentage: number | null;
  status: string | null;
  plugged: string | null;
  health: string | null;
  temperature: number | null;
  voltage: number | null;
  current: number | null;
  ageSeconds: number | null;
}

export interface TermuxWifiInfo {
  ip: string | null;
  ssid: string | null;
  rssi: number | null;
  linkSpeedMbps: number | null;
  frequencyMhz: number | null;
  ageSeconds: number | null;
}

export interface TermuxDeviceStatus {
  isTermux: boolean;
  termuxVersion: string | null;
  prefixDir: string;
  homeDir: string;
  androidVersion: string | null;
  deviceModel: string | null;
  battery: TermuxBatteryInfo | null;
  wifi: TermuxWifiInfo | null;
  termuxApiAvailable: boolean;
  termuxServicesAvailable: boolean;
  storageLinked: boolean;
  panelDetected: boolean;
  wakeLockLikelyActive: boolean | null;
  note: string | null;
}

export type TermuxServiceState =
  | "run"
  | "down"
  | "fail"
  | "finish"
  | "warning"
  | "unknown";

export type TermuxServiceAction =
  | "start"
  | "stop"
  | "restart"
  | "reload"
  | "enable"
  | "disable";

export interface TermuxServiceInfo {
  name: string;
  state: TermuxServiceState;
  pid: number | null;
  sinceSeconds: number | null;
  autostart: boolean;
  hasLog: boolean;
}

export interface TermuxServicesResponse {
  installed: boolean;
  svDir: string;
  services: TermuxServiceInfo[];
}

export interface TermuxActionResult {
  ok: boolean;
  output: string;
}

export interface TermuxServiceLogResult {
  ok: boolean;
  text: string;
  path: string;
}
