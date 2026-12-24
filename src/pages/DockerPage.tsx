import { PageHeader } from "../components/layout/PageHeader";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertIcon,
  AlertStrip,
  ArrowRightIcon,
  Button,
  LayersIcon,
  Led,
  PackageIcon,
  Panel,
  PanelBody,
  PanelHeader,
  PlusIcon,
  RefreshIcon,
  ServerIcon,
  Tag,
  TerminalIcon,
} from "../components/ui";
import {
  ipcDockerAction,
  ipcDockerList,
  ipcDockerLogs,
  ipcDockerRun,
} from "../lib/ipc";
import type {
  DockerContainer,
  DockerContainerAction,
  DockerImage,
  DockerOverview,
  DockerRunRequest,
} from "../lib/types";
import { useAppStore } from "../store/useAppStore";
import { localeTag, tr } from "../lib/tr";

type DockerTab = "containers" | "images";
type ContainerFilter = "all" | "running" | "stopped";
type RestartPolicy = "unless-stopped" | "always" | "on-failure" | "no";

interface RunFormState {
  image: string;
  name: string;
  portsText: string;
  envText: string;
  volumesText: string;
  restartPolicy: RestartPolicy;
}

const INITIAL_RUN_FORM: RunFormState = {
  image: "",
  name: "",
  portsText: "",
  envText: "",
  volumesText: "",
  restartPolicy: "unless-stopped",
};

const RESTART_POLICIES: readonly RestartPolicy[] = [
  "unless-stopped",
  "always",
  "on-failure",
  "no",
];

function parseCommaList(raw: string): string[] {
  return raw
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

function parseLineList(raw: string): string[] {
  return raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
}

function shellQuoteIfNeeded(value: string): string {
  if (/^[a-zA-Z0-9._:/@=-]+$/.test(value)) {
    return value;
  }
  return `'${value.replace(/'/g, `'\\''`)}'`;
}

function buildDryRunCommand(form: RunFormState): string {
  const parts: string[] = ["docker run -d"];
  const name = form.name.trim();
  if (name) {
    parts.push(`--name ${shellQuoteIfNeeded(name)}`);
  }
  if (form.restartPolicy) {
    parts.push(`--restart ${form.restartPolicy}`);
  }
  for (const port of parseCommaList(form.portsText)) {
    parts.push(`-p ${shellQuoteIfNeeded(port)}`);
  }
  for (const env of parseLineList(form.envText)) {
    parts.push(`-e ${shellQuoteIfNeeded(env)}`);
  }
  for (const vol of parseLineList(form.volumesText)) {
    parts.push(`-v ${shellQuoteIfNeeded(vol)}`);
  }
  const image = form.image.trim() || "<imaj:etiket>";
  parts.push(shellQuoteIfNeeded(image));
  return parts.join(" ");
}

function isContainerRunning(container: DockerContainer): boolean {
  return container.state.trim().toLowerCase() === "running";
}

function getContainerLedVariant(state: string): "ok" | "warn" | "err" {
  const normalized = state.trim().toLowerCase();
  if (normalized === "running") return "ok";
  if (normalized === "restarting" || normalized === "paused") return "warn";
  return "err";
}

function shortId(id: string): string {
  return id.replace(/^sha256:/, "").slice(0, 12);
}

function formatErrorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  if (typeof err === "string") return err;
  return tr("Bilinmeyen bir hata oluştu.");
}

export function DockerPage() {
  const activeServerId = useAppStore((s) => s.activeServerId);
  const setActivePage = useAppStore((s) => s.setActivePage);
  const appendTerminalLog = useAppStore((s) => s.appendTerminalLog);

  const [overview, setOverview] = useState<DockerOverview | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<DockerTab>("containers");
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<ContainerFilter>("all");

  const [runPanelOpen, setRunPanelOpen] = useState(false);
  const [runForm, setRunForm] = useState<RunFormState>(INITIAL_RUN_FORM);
  const [runningNewContainer, setRunningNewContainer] = useState(false);

  const [busyContainerId, setBusyContainerId] = useState<string | null>(null);
  const [confirmRemoveId, setConfirmRemoveId] = useState<string | null>(null);

  const [logContainer, setLogContainer] = useState<DockerContainer | null>(null);
  const [logContent, setLogContent] = useState("");
  const [logLoading, setLogLoading] = useState(false);
  const [logError, setLogError] = useState<string | null>(null);

  const fetchSeqRef = useRef(0);
  const runPanelRef = useRef<HTMLDivElement | null>(null);

  const fetchDockerOverview = useCallback(async (serverId: string) => {
    const seq = ++fetchSeqRef.current;
    setLoading(true);
    setError(null);
    try {
      const data = await ipcDockerList(serverId);
      if (fetchSeqRef.current !== seq) return;
      setOverview(data);
    } catch (err) {
      if (fetchSeqRef.current !== seq) return;
      setError(formatErrorMessage(err));
    } finally {
      if (fetchSeqRef.current === seq) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    setOverview(null);
    setError(null);
    setActionNotice(null);
    setConfirmRemoveId(null);
    setLogContainer(null);
    setLogContent("");
    setLogError(null);

    if (!activeServerId) return;
    void fetchDockerOverview(activeServerId);
  }, [activeServerId, fetchDockerOverview]);

  const containers = overview?.containers ?? [];
  const images = overview?.images ?? [];

  const runningCount = useMemo(
    () => containers.filter((c) => isContainerRunning(c)).length,
    [containers]
  );
  const stoppedCount = containers.length - runningCount;

  const filteredContainers = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return containers.filter((c) => {
      const running = isContainerRunning(c);
      if (statusFilter === "running" && !running) return false;
      if (statusFilter === "stopped" && running) return false;
      if (!query) return true;
      return (
        c.name.toLowerCase().includes(query) ||
        c.id.toLowerCase().includes(query) ||
        c.image.toLowerCase().includes(query) ||
        c.ports.toLowerCase().includes(query)
      );
    });
  }, [containers, searchQuery, statusFilter]);

  const dryRunCommand = useMemo(() => buildDryRunCommand(runForm), [runForm]);

  const handleContainerAction = async (
    container: DockerContainer,
    action: DockerContainerAction
  ) => {
    if (!activeServerId || busyContainerId) return;
    setBusyContainerId(container.id);
    setError(null);
    setActionNotice(null);
    try {
      const msg = await ipcDockerAction(activeServerId, container.id, action);
      setConfirmRemoveId(null);
      if (action === "remove" && logContainer?.id === container.id) {
        setLogContainer(null);
        setLogContent("");
      }
      setActionNotice(
        msg?.trim() || tr("{0} üzerinde '{1}' işlemi tamamlandı.", container.name, action)
      );
      await fetchDockerOverview(activeServerId);
    } catch (err) {
      setError(formatErrorMessage(err));
    } finally {
      setBusyContainerId(null);
    }
  };

  const handleOpenLogs = async (container: DockerContainer) => {
    if (!activeServerId) return;
    setLogContainer(container);
    setLogLoading(true);
    setLogError(null);
    try {
      const output = await ipcDockerLogs(activeServerId, container.id, 120);
      setLogContent(output);
    } catch (err) {
      setLogError(formatErrorMessage(err));
    } finally {
      setLogLoading(false);
    }
  };

  const handleSendLogsToDoctor = () => {
    if (!logContainer) return;
    const lines = logContent
      .split(/\r?\n/)
      .map((l) => l.trimEnd())
      .filter((l) => l.trim().length > 0);
    appendTerminalLog(
      tr("[DOCKER:{0}] Son konteyner logları ({1}):", logContainer.name, shortId(logContainer.id))
    );
    for (const line of lines.slice(-48)) {
      appendTerminalLog(line);
    }
    setActivePage("terminal");
  };

  const handleRunContainer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeServerId || runningNewContainer) return;
    const image = runForm.image.trim();
    if (!image) {
      setError(tr("Çalıştırmak için bir konteyner imajı belirtin."));
      return;
    }

    const request: DockerRunRequest = {
      image,
      name: runForm.name.trim() || undefined,
      ports: parseCommaList(runForm.portsText),
      envVars: parseLineList(runForm.envText),
      volumes: parseLineList(runForm.volumesText),
      restartPolicy: runForm.restartPolicy,
    };

    setRunningNewContainer(true);
    setError(null);
    setActionNotice(null);
    try {
      const result = await ipcDockerRun(activeServerId, request);
      setActionNotice(
        result?.trim() || tr("{0} imajından yeni konteyner başlatıldı.", image)
      );
      setRunForm(INITIAL_RUN_FORM);
      setRunPanelOpen(false);
      setActiveTab("containers");
      await fetchDockerOverview(activeServerId);
    } catch (err) {
      setError(formatErrorMessage(err));
    } finally {
      setRunningNewContainer(false);
    }
  };

  const handleRunWithImage = (img: DockerImage) => {
    const hasTag = img.tag && img.tag !== "<none>";
    const hasRepo = img.repository && img.repository !== "<none>";
    const imageRef = hasRepo
      ? hasTag
        ? `${img.repository}:${img.tag}`
        : img.repository
      : shortId(img.id);

    setRunForm((prev) => ({
      ...prev,
      image: imageRef,
    }));
    setRunPanelOpen(true);
    setTimeout(() => {
      runPanelRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }, 0);
  };

  if (!activeServerId) {
    return (
      <div className="space-y-4">
        <Panel>
          <PanelHeader title={tr("Docker yönetimi")} />
          <PanelBody className="flex flex-col items-start gap-3 py-6">
            <div className="flex items-center gap-2 text-ink">
              <ServerIcon size={16} className="text-ink-secondary" />
              <span className="font-sans text-[14px] font-semibold">
                {tr("Aktif Sunucu Seçilmedi")}
              </span>
            </div>
            <p className="max-w-[560px] text-[13px] text-ink-secondary">
              {tr("Docker konteynerlerini ve yerel imajları yönetmek için önce Sunucu Kasası üzerinden bir sunucu ekleyin veya seçin.")}
            </p>
            <Button variant="primary" onClick={() => setActivePage("vault")}>
              <span>{tr("06 / Kasa & Zırhlama Sayfasına Git")}</span>
              <ArrowRightIcon size={14} />
            </Button>
          </PanelBody>
        </Panel>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <PageHeader
        pageId="docker"
        meta={
          overview ? (
            <>
              <span>
                {tr("{0} çalışan, {1} durdurulmuş konteyner", runningCount, stoppedCount)}
              </span>
              {overview.dockerVersion && (
                <span title={overview.dockerVersion}>
                  Docker{" "}
                  {overview.dockerVersion.match(/\d+\.\d+\.\d+/)?.[0] ??
                    overview.dockerVersion}
                </span>
              )}
            </>
          ) : undefined
        }
      >
          <Button
            variant="default"
            onClick={() => void fetchDockerOverview(activeServerId)}
            disabled={loading}
          >
            <RefreshIcon size={14} className={loading ? "animate-spin" : ""} />
            <span>{loading ? tr("Yenileniyor...") : tr("Yenile")}</span>
          </Button>
          <Button
            variant={runPanelOpen ? "hard" : "primary"}
            onClick={() => setRunPanelOpen((v) => !v)}
            disabled={overview?.dockerInstalled === false}
          >
            <PlusIcon size={14} />
            <span>
              {runPanelOpen ? tr("Formu Kapat") : tr("Yeni Konteyner Çalıştır")}
            </span>
          </Button>
      </PageHeader>

      {/* Hata veya İşlem Bildirimi */}
      {error && (
        <AlertStrip
          variant="conflict"
          right={
            <Button
              size="sm"
              variant="default"
              onClick={() => void fetchDockerOverview(activeServerId)}
            >
              {tr("Tekrar Dene")}
            </Button>
          }
        >
          <AlertIcon size={15} className="shrink-0 text-status-err" />
          <span className="text-[12.5px] text-ink">{error}</span>
        </AlertStrip>
      )}

      {actionNotice && (
        <AlertStrip
          variant="protected"
          right={
            <Button
              size="sm"
              variant="default"
              onClick={() => setActionNotice(null)}
            >
              {tr("Kapat")}
            </Button>
          }
        >
          <Led variant="ok" />
          <span className="font-mono text-[12px] text-ink">{actionNotice}</span>
        </AlertStrip>
      )}

      {/* Docker Kurulu Değil Uyarısı */}
      {overview && overview.dockerInstalled === false && (
        <AlertStrip
          variant="warn"
          right={
            <Button
              size="sm"
              variant="primary"
              onClick={() => setActivePage("catalog")}
            >
              <PackageIcon size={13} />
              <span>{tr("02 / Paket Kataloğu'ndan Kur")}</span>
              <ArrowRightIcon size={13} />
            </Button>
          }
        >
          <AlertIcon size={15} className="shrink-0 text-status-warn" />
          <div className="min-w-0">
            <span className="font-semibold text-ink">
              {tr("Bu sunucuda Docker kurulu değil.")}
            </span>{" "}
            <span className="text-[12.5px] text-ink-secondary">
              {tr("Konteyner yönetimi için Paket Kataloğu üzerinden Docker Engine reçetesini kurabilirsiniz.")}
            </span>
          </div>
        </AlertStrip>
      )}

      {/* Yeni Konteyner Çalıştır Paneli */}
      {runPanelOpen && overview?.dockerInstalled !== false && (
        <div ref={runPanelRef}>
          <Panel>
            <PanelHeader
              title={tr("Yeni konteyner çalıştır")}
              right={
                <Button
                  size="sm"
                  variant="default"
                  onClick={() => setRunPanelOpen(false)}
                >
                  {tr("Kapat")}
                </Button>
              }
            />
            <PanelBody>
              <form onSubmit={handleRunContainer} className="space-y-3.5">
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-4">
                  <label className="block space-y-1">
                    <span className="font-sans text-[11.5px] font-semibold text-ink-secondary">
                      {tr("İmaj *")}
                    </span>
                    <input
                      type="text"
                      required
                      value={runForm.image}
                      onChange={(e) =>
                        setRunForm((p) => ({ ...p, image: e.target.value }))
                      }
                      placeholder="nginx:alpine"
                      className="w-full rounded-[2px] border border-hairline bg-surface px-2.5 py-1.5 font-mono text-[12.5px] text-ink outline-none focus:border-hard"
                    />
                  </label>

                  <label className="block space-y-1">
                    <span className="font-sans text-[11.5px] font-semibold text-ink-secondary">
                      {tr("Konteyner Adı (Opsiyonel)")}
                    </span>
                    <input
                      type="text"
                      value={runForm.name}
                      onChange={(e) =>
                        setRunForm((p) => ({ ...p, name: e.target.value }))
                      }
                      placeholder="web-proxy"
                      className="w-full rounded-[2px] border border-hairline bg-surface px-2.5 py-1.5 font-mono text-[12.5px] text-ink outline-none focus:border-hard"
                    />
                  </label>

                  <label className="block space-y-1">
                    <span className="font-sans text-[11.5px] font-semibold text-ink-secondary">
                      {tr("Port Yönlendirmeleri")}
                    </span>
                    <input
                      type="text"
                      value={runForm.portsText}
                      onChange={(e) =>
                        setRunForm((p) => ({ ...p, portsText: e.target.value }))
                      }
                      placeholder="8080:80, 8443:443"
                      className="w-full rounded-[2px] border border-hairline bg-surface px-2.5 py-1.5 font-mono text-[12.5px] text-ink outline-none focus:border-hard"
                    />
                  </label>

                  <label className="block space-y-1">
                    <span className="font-sans text-[11.5px] font-semibold text-ink-secondary">
                      {tr("Yeniden Başlatma Politikası")}
                    </span>
                    <select
                      value={runForm.restartPolicy}
                      onChange={(e) =>
                        setRunForm((p) => ({
                          ...p,
                          restartPolicy: e.target.value as RestartPolicy,
                        }))
                      }
                      className="w-full rounded-[2px] border border-hairline bg-surface px-2.5 py-1.5 font-mono text-[12.5px] text-ink outline-none focus:border-hard"
                    >
                      {RESTART_POLICIES.map((policy) => (
                        <option key={policy} value={policy}>
                          {policy}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  <label className="block space-y-1">
                    <span className="font-sans text-[11.5px] font-semibold text-ink-secondary">
                      {tr("Ortam Değişkenleri (Satır başına KEY=VALUE)")}
                    </span>
                    <textarea
                      rows={3}
                      value={runForm.envText}
                      onChange={(e) =>
                        setRunForm((p) => ({ ...p, envText: e.target.value }))
                      }
                      placeholder={"NODE_ENV=production\nPORT=3000"}
                      className="w-full rounded-[2px] border border-hairline bg-surface px-2.5 py-1.5 font-mono text-[12px] text-ink outline-none focus:border-hard"
                    />
                  </label>

                  <label className="block space-y-1">
                    <span className="font-sans text-[11.5px] font-semibold text-ink-secondary">
                      {tr("Hacimler (Satır başına /host:/container)")}
                    </span>
                    <textarea
                      rows={3}
                      value={runForm.volumesText}
                      onChange={(e) =>
                        setRunForm((p) => ({ ...p, volumesText: e.target.value }))
                      }
                      placeholder={"/opt/app/data:/var/lib/data\n/etc/nginx/conf.d:/etc/nginx/conf.d:ro"}
                      className="w-full rounded-[2px] border border-hairline bg-surface px-2.5 py-1.5 font-mono text-[12px] text-ink outline-none focus:border-hard"
                    />
                  </label>
                </div>

                {/* Dry-Run Komut Önizlemesi */}
                <div className="space-y-1">
                  <div className="font-sans text-[11.5px] font-semibold text-ink-muted">
                    {tr("Dry-run Docker run komutu önizlemesi")}
                  </div>
                  <div className="overflow-x-auto rounded-[2px] border border-term-border bg-term-bg px-3 py-2.5 font-mono text-[12px] text-term-ink">
                    <code>{dryRunCommand}</code>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                  <Button
                    type="button"
                    variant="default"
                    onClick={() => setRunForm(INITIAL_RUN_FORM)}
                    disabled={runningNewContainer}
                  >
                    {tr("Temizle")}
                  </Button>
                  <Button
                    type="submit"
                    variant="primary"
                    disabled={runningNewContainer || !runForm.image.trim()}
                  >
                    <PlusIcon size={14} />
                    <span>
                      {runningNewContainer
                        ? tr("Çalıştırılıyor...")
                        : tr("Konteyneri Çalıştır")}
                    </span>
                  </Button>
                </div>
              </form>
            </PanelBody>
          </Panel>
        </div>
      )}

      {/* Sekme Çubuğu */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-hairline">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setActiveTab("containers")}
            className={`cursor-pointer -mb-px border-b-2 px-3 py-2 font-sans text-[12px] font-semibold transition-colors ${
              activeTab === "containers"
                ? "border-b-accent text-ink"
                : "border-b-transparent text-ink-secondary hover:text-ink"
            }`}
          >
            {tr("Konteynerler ({0})", containers.length)}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("images")}
            className={`cursor-pointer -mb-px border-b-2 px-3 py-2 font-sans text-[12px] font-semibold transition-colors ${
              activeTab === "images"
                ? "border-b-accent text-ink"
                : "border-b-transparent text-ink-secondary hover:text-ink"
            }`}
          >
            {tr("Yerel İmajlar ({0})", images.length)}
          </button>
        </div>

        {overview?.fetchedAtIso && (
          <span className="tabular-mono pb-1 text-[11px] text-ink-muted">
            {tr("Son tarama: {0}", new Date(overview.fetchedAtIso).toLocaleTimeString(localeTag()))}
          </span>
        )}
      </div>

      {/* Konteynerler Sekmesi */}
      {activeTab === "containers" && (
        <Panel>
          <PanelHeader
            title={tr("Konteyner envanteri")}
            right={
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={tr("Ad, ID, imaj veya port ara...")}
                  className="w-[210px] rounded-[2px] border border-hairline bg-card px-2.5 py-1 font-mono text-[12px] text-ink outline-none focus:border-hard"
                />
                <div className="flex items-center rounded-[2px] border border-hairline bg-card p-0.5">
                  {(
                    [
                      { id: "all", label: tr("Tümü") },
                      { id: "running", label: tr("Çalışan") },
                      { id: "stopped", label: tr("Durdurulmuş") },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setStatusFilter(opt.id)}
                      className={`cursor-pointer rounded-[2px] px-2.5 py-1 font-sans text-[11.5px] font-semibold transition-colors ${
                        statusFilter === opt.id
                          ? "bg-ink text-card"
                          : "text-ink-secondary hover:bg-hover hover:text-ink"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            }
          />
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-hairline font-sans text-[11.5px] font-semibold text-ink-secondary">
                  <th className="px-3.5 py-2.5">{tr("Durum")}</th>
                  <th className="px-3.5 py-2.5">{tr("Konteyner / ID")}</th>
                  <th className="px-3.5 py-2.5">{tr("İmaj")}</th>
                  <th className="px-3.5 py-2.5">{tr("Çalışma Bilgisi")}</th>
                  <th className="px-3.5 py-2.5">{tr("Portlar")}</th>
                  <th className="px-3.5 py-2.5 text-right">{tr("Aksiyonlar")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline">
                {loading && !overview ? (
                  <tr>
                    <td
                      colSpan={6}
                      className="px-3.5 py-8 text-center font-mono text-[12px] text-ink-muted"
                    >
                      {tr("Konteyner listesi sunucudan alınıyor...")}
                    </td>
                  </tr>
                ) : filteredContainers.length === 0 ? (
                  <tr>
                    <td
                      colSpan={6}
                      className="px-3.5 py-8 text-center text-[12.5px] text-ink-muted"
                    >
                      {containers.length === 0
                        ? tr("Bu sunucuda kayıtlı konteyner bulunamadı.")
                        : tr("Arama veya durum filtresine uyan konteyner yok.")}
                    </td>
                  </tr>
                ) : (
                  filteredContainers.map((container) => {
                    const running = isContainerRunning(container);
                    const isBusy = busyContainerId === container.id;
                    const confirmingRemove = confirmRemoveId === container.id;
                    return (
                      <tr
                        key={container.id}
                        className="hover:bg-hover/60 transition-colors"
                      >
                        <td className="px-3.5 py-2.5 align-middle">
                          <div className="flex items-center gap-2">
                            <Led variant={getContainerLedVariant(container.state)} />
                            <span className="font-sans text-[11.5px] text-ink-secondary">
                              {container.state}
                            </span>
                          </div>
                        </td>
                        <td className="px-3.5 py-2.5 align-middle">
                          <div className="font-semibold text-ink">
                            {container.name}
                          </div>
                          <div className="tabular-mono text-[11px] text-ink-muted">
                            {shortId(container.id)}
                          </div>
                        </td>
                        <td className="px-3.5 py-2.5 align-middle font-mono text-[12px] text-ink">
                          {container.image}
                        </td>
                        <td className="px-3.5 py-2.5 align-middle text-[12px] text-ink-secondary">
                          {container.status || "—"}
                        </td>
                        <td className="px-3.5 py-2.5 align-middle font-mono text-[11.5px] text-ink-secondary">
                          {container.ports?.trim() || "—"}
                        </td>
                        <td className="px-3.5 py-2.5 align-middle">
                          <div className="flex flex-wrap items-center justify-end gap-0.5 xl:flex-nowrap">
                            {running ? (
                              <Button
                                size="sm"
                                variant="quiet"
                                disabled={isBusy}
                                onClick={() =>
                                  void handleContainerAction(container, "stop")
                                }
                              >
                                {isBusy ? "..." : tr("Durdur")}
                              </Button>
                            ) : (
                              <Button
                                size="sm"
                                variant="default"
                                disabled={isBusy}
                                onClick={() =>
                                  void handleContainerAction(container, "start")
                                }
                              >
                                {isBusy ? "..." : tr("Başlat")}
                              </Button>
                            )}

                            <Button
                              size="sm"
                              variant="quiet"
                              disabled={isBusy}
                              onClick={() =>
                                void handleContainerAction(container, "restart")
                              }
                            >
                              {tr("Yeniden Başlat")}
                            </Button>

                            <Button
                              size="sm"
                              variant="quiet"
                              disabled={isBusy}
                              onClick={() => void handleOpenLogs(container)}
                            >
                              {tr("Loglar")}
                            </Button>

                            {confirmingRemove ? (
                              <div className="flex items-center gap-1">
                                <Button
                                  size="sm"
                                  variant="primary"
                                  disabled={isBusy}
                                  onClick={() =>
                                    void handleContainerAction(
                                      container,
                                      "remove"
                                    )
                                  }
                                >
                                  {tr("Silmeyi Onayla")}
                                </Button>
                                <Button
                                  size="sm"
                                  variant="quiet"
                                  disabled={isBusy}
                                  onClick={() => setConfirmRemoveId(null)}
                                >
                                  {tr("İptal")}
                                </Button>
                              </div>
                            ) : (
                              <Button
                                size="sm"
                                variant="quiet"
                                disabled={isBusy}
                                onClick={() => setConfirmRemoveId(container.id)}
                                className="text-status-err hover:border-status-err"
                              >
                                {tr("Sil")}
                              </Button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </Panel>
      )}

      {/* Yerel İmajlar Sekmesi */}
      {activeTab === "images" && (
        <Panel>
          <PanelHeader title={tr("Yerel Docker imajları")} />
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-hairline font-sans text-[11.5px] font-semibold text-ink-secondary">
                  <th className="px-3.5 py-2.5">Repository</th>
                  <th className="px-3.5 py-2.5">Tag</th>
                  <th className="px-3.5 py-2.5">{tr("İmaj ID")}</th>
                  <th className="px-3.5 py-2.5">{tr("Boyut")}</th>
                  <th className="px-3.5 py-2.5">{tr("Oluşturulma")}</th>
                  <th className="px-3.5 py-2.5 text-right">{tr("İşlem")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline">
                {loading && !overview ? (
                  <tr>
                    <td
                      colSpan={6}
                      className="px-3.5 py-8 text-center font-mono text-[12px] text-ink-muted"
                    >
                      {tr("İmaj listesi sunucudan alınıyor...")}
                    </td>
                  </tr>
                ) : images.length === 0 ? (
                  <tr>
                    <td
                      colSpan={6}
                      className="px-3.5 py-8 text-center text-[12.5px] text-ink-muted"
                    >
                      {tr("Bu sunucuda yerel Docker imajı bulunamadı.")}
                    </td>
                  </tr>
                ) : (
                  images.map((img) => (
                    <tr
                      key={`${img.id}-${img.repository}-${img.tag}`}
                      className="hover:bg-hover/60 transition-colors"
                    >
                      <td className="px-3.5 py-2.5 align-middle font-mono text-[12.5px] font-semibold text-ink">
                        {img.repository}
                      </td>
                      <td className="px-3.5 py-2.5 align-middle">
                        <Tag variant="default">{img.tag || "latest"}</Tag>
                      </td>
                      <td className="px-3.5 py-2.5 align-middle tabular-mono text-[12px] text-ink-secondary">
                        {shortId(img.id)}
                      </td>
                      <td className="px-3.5 py-2.5 align-middle tabular-mono text-[12px] text-ink">
                        {img.size}
                      </td>
                      <td className="px-3.5 py-2.5 align-middle text-[12px] text-ink-secondary">
                        {img.createdSince}
                      </td>
                      <td className="px-3.5 py-2.5 align-middle text-right">
                        <Button
                          size="sm"
                          variant="primary"
                          onClick={() => handleRunWithImage(img)}
                        >
                          <LayersIcon size={13} />
                          <span>{tr("Bu İmajla Çalıştır")}</span>
                        </Button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </Panel>
      )}

      {/* Canlı Konteyner Log Kuyusu */}
      {logContainer && (
        <Panel className="border-term-border bg-term-bg text-term-ink">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-term-border px-3.5 py-2.5">
            <div className="flex items-center gap-2">
              <TerminalIcon size={14} className="text-term-ok" />
              <span className="font-sans text-[11.5px] font-semibold text-term-ink">
                {tr("Canlı konteyner log kuyusu — {0}", logContainer.name)}
              </span>
              <span className="tabular-mono text-[11px] text-term-muted">
                {tr("({0} · son 120 satır)", shortId(logContainer.id))}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                size="sm"
                variant="default"
                onClick={() => void handleOpenLogs(logContainer)}
                disabled={logLoading}
              >
                <RefreshIcon
                  size={13}
                  className={logLoading ? "animate-spin" : ""}
                />
                <span>{logLoading ? tr("Yükleniyor...") : tr("Yenile")}</span>
              </Button>
              <Button
                size="sm"
                variant="primary"
                onClick={handleSendLogsToDoctor}
                disabled={logLoading || !logContent.trim()}
              >
                <span>{tr("Hata Doktoruna Gönder (05)")}</span>
                <ArrowRightIcon size={13} />
              </Button>
              <Button
                size="sm"
                variant="default"
                onClick={() => {
                  setLogContainer(null);
                  setLogContent("");
                  setLogError(null);
                }}
              >
                {tr("Kapat")}
              </Button>
            </div>
          </div>

          <div className="max-h-[340px] overflow-auto bg-term-bg p-3.5 font-mono text-[12px] leading-[1.55] text-term-ink">
            {logLoading && !logContent ? (
              <div className="text-term-muted">
                {tr("Konteyner logları getiriliyor...")}
              </div>
            ) : logError ? (
              <div className="text-term-err">{logError}</div>
            ) : logContent.trim() ? (
              <pre className="m-0 whitespace-pre-wrap break-all font-mono text-[12px]">
                {logContent}
              </pre>
            ) : (
              <div className="text-term-muted">
                {tr("Bu konteyner için gösterilecek log çıktısı bulunmuyor.")}
              </div>
            )}
          </div>
        </Panel>
      )}
    </div>
  );
}
