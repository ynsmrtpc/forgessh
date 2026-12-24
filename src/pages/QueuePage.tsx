import { PageHeader } from "../components/layout/PageHeader";
import { type RefObject, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertIcon,
  AlertStrip,
  ArrowRightIcon,
  Button,
  CheckIcon,
  Led,
  Panel,
  PanelBody,
  PanelHeader,
  QueueIcon,
  ShieldIcon,
  Tag,
  TerminalIcon,
} from "../components/ui";
import { ipcBuildDryRunPlan, isTauriRuntime } from "../lib/ipc";
import { isTermuxServer, SWAP_INSTALL_STEPS } from "../lib/platform";
import type {
  DryRunPlan,
  DryRunStep,
  PortConflict,
  QueueItem,
  RecipeSpec,
  ServerInventory,
  ServerProfile,
} from "../lib/types";
import { useAppStore } from "../store/useAppStore";
import { tr, trBackend } from "../lib/tr";

/** Reçete bu portu `{{port:N}}` ile parametrelediyse port gerçekten değiştirilebilir. */
function canOverridePort(recipe: RecipeSpec | undefined, port: number): boolean {
  return Boolean(
    recipe?.install_steps.some((step) => step.includes(`{{port:${port}}}`))
  );
}

function findNextFreePort(startPort: number, occupied: Set<number>): number {
  const preferred =
    startPort === 80 ? 8080 : startPort === 443 ? 8443 : startPort + 1;
  let candidate = preferred;
  while (candidate <= 65535 && occupied.has(candidate)) {
    candidate += 1;
  }
  if (candidate <= 65535 && !occupied.has(candidate)) {
    return candidate;
  }
  for (let p = 1024; p <= 65535; p += 1) {
    if (!occupied.has(p)) return p;
  }
  return startPort + 1000;
}

function computeLocalDryRunPlan(
  serverId: string,
  server: ServerProfile | undefined,
  inventory: ServerInventory | undefined,
  queue: QueueItem[],
  recipes: RecipeSpec[],
  isTermux: boolean
): DryRunPlan {
  const ramTotalMb = inventory?.ramTotalMb ?? server?.ramTotalMb ?? 0;
  const swapTotalMb = inventory?.swapTotalMb ?? server?.swapTotalMb ?? 0;
  const swapRecommended =
    !isTermux && ramTotalMb > 0 && ramTotalMb <= 2048 && swapTotalMb === 0;
  const hasSwapInQueue = queue.some(
    (item) =>
      item.recipeId === "swap-2gb" ||
      item.recipeId.includes("swap") ||
      Boolean(item.injectedBySystem)
  );

  const steps: DryRunStep[] = [];
  if (swapRecommended && !hasSwapInQueue) {
    steps.push({
      itemId: "auto-swap-2gb",
      itemName: tr("2 GB Swap Dosyası (Düşük RAM Koruması)"),
      commands: SWAP_INSTALL_STEPS,
      ports: [],
      minRamMb: 0,
      injectedBySystem: true,
    });
  }

  const occupiedPorts = new Set<number>(
    (inventory?.listeningPorts ?? []).map((lp) => lp.port)
  );
  for (const item of queue) {
    for (const origPort of item.ports) {
      occupiedPorts.add(item.portOverrides?.[origPort] ?? origPort);
    }
  }

  const conflicts: PortConflict[] = [];
  const seenQueuePorts = new Map<number, string>();
  const openPortSet = new Set<number>();
  let totalMinRamMb = 0;

  for (const item of queue) {
    const recipe = recipes.find((r) => r.id === item.recipeId);
    const effectivePorts = item.ports.map(
      (origPort) => item.portOverrides?.[origPort] ?? origPort
    );
    const baseCommands =
      item.customSteps && item.customSteps.length > 0
        ? item.customSteps
        : (recipe?.install_steps ?? [
            isTermux
              ? `pkg install -y ${item.recipeId}`
              : `apt-get install -y ${item.recipeId}`,
          ]);

    const renderPorts = (cmd: string) =>
      item.ports.reduce(
        (acc, origPort) =>
          acc.split(`{{port:${origPort}}}`).join(
            String(item.portOverrides?.[origPort] ?? origPort)
          ),
        cmd
      );
    const commands = baseCommands.map(renderPorts);

    const minRamMb = recipe?.min_ram_mb ?? 0;
    totalMinRamMb += minRamMb;

    for (const effectivePort of effectivePorts) {
      openPortSet.add(effectivePort);

      const activeListener = inventory?.listeningPorts.find(
        (lp) => lp.port === effectivePort
      );
      if (activeListener) {
        const suggestedPort = findNextFreePort(effectivePort, occupiedPorts);
        occupiedPorts.add(suggestedPort);
        conflicts.push({
          port: effectivePort,
          sourceA: `${activeListener.process} (Sunucu :${activeListener.port})`,
          sourceB: item.name,
          severity: "err",
          suggestedPort,
        });
      }

      const previousSource = seenQueuePorts.get(effectivePort);
      if (previousSource && previousSource !== item.name) {
        const suggestedPort = findNextFreePort(effectivePort, occupiedPorts);
        occupiedPorts.add(suggestedPort);
        conflicts.push({
          port: effectivePort,
          sourceA: previousSource,
          sourceB: item.name,
          severity: "err",
          suggestedPort,
        });
      } else {
        seenQueuePorts.set(effectivePort, item.name);
      }
    }

    steps.push({
      itemId: item.id,
      itemName: item.name,
      commands,
      ports: effectivePorts,
      minRamMb,
      injectedBySystem: Boolean(item.injectedBySystem),
      verifyCmd:
        recipe && !item.customSteps ? renderPorts(recipe.verify_cmd) : null,
    });
  }

  return {
    serverId,
    steps,
    conflicts,
    totalMinRamMb,
    swapRecommended,
    openPorts: Array.from(openPortSet).sort((a, b) => a - b),
  };
}

interface ConflictTarget {
  item: QueueItem;
  originalPort: number;
  canOverride: boolean;
}

/** Çakışan öğelerden portu değiştirilebilen varsa onu, yoksa kuyruktan çıkarılabilecek olanı döner. */
function findConflictTarget(
  conflict: PortConflict,
  queue: QueueItem[],
  recipes: RecipeSpec[]
): ConflictTarget | null {
  const matchItem = (item: QueueItem): number | null => {
    const found = item.ports.find(
      (orig) => (item.portOverrides?.[orig] ?? orig) === conflict.port
    );
    return found !== undefined ? found : null;
  };

  const targets: ConflictTarget[] = [];
  for (const source of [conflict.sourceB, conflict.sourceA]) {
    for (const item of queue) {
      if (item.name !== source) continue;
      const originalPort = matchItem(item);
      if (originalPort === null) continue;
      const recipe = recipes.find((r) => r.id === item.recipeId);
      targets.push({
        item,
        originalPort,
        canOverride: canOverridePort(recipe, originalPort),
      });
    }
  }
  return targets.find((t) => t.canOverride) ?? targets[0] ?? null;
}

export function QueuePage() {
  const servers = useAppStore((s) => s.servers);
  const activeServerId = useAppStore((s) => s.activeServerId);
  const inventories = useAppStore((s) => s.inventories);
  const recipes = useAppStore((s) => s.recipes);
  const queue = useAppStore((s) => s.queue);
  const removeFromQueue = useAppStore((s) => s.removeFromQueue);
  const clearQueue = useAppStore((s) => s.clearQueue);
  const updateQueuePortOverride = useAppStore((s) => s.updateQueuePortOverride);
  const installLogs = useAppStore((s) => s.installLogs);
  const isExecutingQueue = useAppStore((s) => s.isExecutingQueue);
  const executeQueue = useAppStore((s) => s.executeQueue);
  const cancelRequested = useAppStore((s) => s.cancelRequested);
  const cancelQueue = useAppStore((s) => s.cancelQueue);
  const setActivePage = useAppStore((s) => s.setActivePage);

  const server =
    servers.find((item) => item.id === activeServerId) ?? servers[0];
  const inventory = server ? inventories[server.id] : undefined;
  const isTermux = isTermuxServer(server, inventory);

  const localPlan = useMemo(() => {
    if (queue.length === 0 || !server) return null;
    return computeLocalDryRunPlan(
      server.id,
      server,
      inventory,
      queue,
      recipes,
      isTermux
    );
  }, [server, inventory, queue, recipes, isTermux]);

  const [tauriPlan, setTauriPlan] = useState<DryRunPlan | null>(null);
  const [planLoading, setPlanLoading] = useState(false);

  useEffect(() => {
    if (!isTauriRuntime() || !server || queue.length === 0) {
      setTauriPlan(null);
      setPlanLoading(false);
      return;
    }

    let cancelled = false;
    setPlanLoading(true);
    void ipcBuildDryRunPlan(server.id, queue)
      .then((plan) => {
        if (!cancelled) {
          setTauriPlan(plan);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setTauriPlan(null);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setPlanLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [server, queue]);

  const dryRunPlan = isTauriRuntime() ? (tauriPlan ?? localPlan) : localPlan;
  const conflicts = dryRunPlan?.conflicts ?? [];
  const hasConflicts = conflicts.length > 0;
  const hasLogErrors = installLogs.some((ev) => ev.level === "err");
  const wasCancelled = installLogs.some((ev) => ev.level === "cancelled");
  const hasLogWarnings =
    wasCancelled || installLogs.some((ev) => ev.level === "warn");
  const ramTotalMb = inventory?.ramTotalMb ?? server?.ramTotalMb ?? 0;
  const swapTotalMb = inventory?.swapTotalMb ?? server?.swapTotalMb ?? 0;

  const logScrollRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const el = logScrollRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, [installLogs.length]);

  const executionStatusVariant: "ok" | "warn" | "err" | "accent" = hasLogErrors
    ? "err"
    : isExecutingQueue
      ? "accent"
      : installLogs.length > 0 && !hasLogWarnings
        ? "ok"
        : "warn";

  const executionStatusLabel = hasLogErrors
    ? tr("Hata oluştu")
    : isExecutingQueue
      ? tr("Çalışıyor")
      : installLogs.length > 0
        ? wasCancelled
          ? tr("Durduruldu")
          : hasLogWarnings
            ? tr("Uyarıyla tamamlandı")
            : tr("Tamamlandı")
        : tr("Beklemede");

  return (
    <div className="flex flex-col gap-4">
      <PageHeader pageId="queue">
          <Button
            size="sm"
            disabled={queue.length === 0 || isExecutingQueue}
            onClick={clearQueue}
          >
            {tr("Kuyruğu Temizle")}
          </Button>
          {isExecutingQueue && (
            <Button
              size="sm"
              variant={cancelRequested === "after" ? "primary" : "default"}
              disabled={cancelRequested === "now"}
              onClick={() => void cancelQueue()}
            >
              {cancelRequested === null
                ? tr("Durdur")
                : cancelRequested === "after"
                  ? tr("Komutu Şimdi Sonlandır")
                  : tr("Sonlandırılıyor...")}
            </Button>
          )}
          <Button
            variant="primary"
            size="sm"
            disabled={
              queue.length === 0 ||
              hasConflicts ||
              isExecutingQueue ||
              !server
            }
            onClick={() => void executeQueue()}
          >
            {isExecutingQueue
              ? tr("Kurulum çalışıyor...")
              : tr("Planı Sunucuda Çalıştır")}
          </Button>
      </PageHeader>

      {cancelRequested !== null && (
        <AlertStrip variant="warn">
          <AlertIcon size={15} className="shrink-0 text-status-warn" />
          <span className="text-[12.5px] text-ink">
            {cancelRequested === "after"
              ? tr("Çalışan komut bitince kuyruk duracak. Komut takıldıysa hemen sonlandırabilirsiniz; paket kurulumu yarıda kesilirse sistem paketleri onarım isteyebilir.")
              : tr("Çalışan komut sonlandırılıyor, en fazla 20 saniye sürer. Yarıda kalan paket kurulumu için terminalde sudo dpkg --configure -a gerekebilir.")}
          </span>
        </AlertStrip>
      )}

      {queue.length === 0 ? (
        <Panel>
          <PanelHeader
            title={
              <span className="inline-flex items-center gap-2">
                <QueueIcon size={14} className="text-accent" />
                <span>{tr("Bekleyen işlemler")}</span>
              </span>
            }
          />
          <PanelBody>
            <div className="flex flex-col items-start gap-3 py-2">
              <div className="font-display text-[14px] font-bold text-ink">
                {tr("Kurulum kuyruğu şu anda boş")}
              </div>
              <p className="text-[12.5px] text-ink-secondary">
                {tr("Paket Kataloğu üzerinden reçete ekleyebilir veya Genel Bakış ekranından tek tıkla sistem adımlarını kuyruğa alabilirsiniz. Eklenen adımlar burada Dry-Run ön izlemesi ve port çakışma denetiminden geçer.")}
              </p>
              <Button
                variant="primary"
                size="sm"
                onClick={() => setActivePage("catalog")}
              >
                {tr("Paket Kataloğuna Git")}
              </Button>
            </div>
          </PanelBody>
        </Panel>
      ) : (
        <>
          {dryRunPlan?.swapRecommended && (
            <AlertStrip
              variant="warn"
              right={<Tag variant="accent">{tr("Otomatik enjeksiyon")}</Tag>}
            >
              <ShieldIcon size={15} className="shrink-0 text-status-warn" />
              <div className="text-[12.5px] text-ink">
                <span className="font-semibold">{tr("Düşük RAM Koruyucusu:")}</span>{" "}{tr("Sunucu belleği")}{" "}
                <span className="tabular-mono font-semibold">
                  {ramTotalMb} MB
                </span>{" "}{tr("ve aktif Swap")}{" "}
                <span className="tabular-mono font-semibold">
                  {swapTotalMb} MB
                </span>
                {tr(". Kurulum öncesi 1. sıraya 2 GB Swap oluşturma adımı otomatik enjekte edildi.")}
              </div>
            </AlertStrip>
          )}

          {hasConflicts && (
            <div className="flex flex-col gap-2">
              {conflicts.map((conflict, idx) => {
                const target = findConflictTarget(conflict, queue, recipes);
                return (
                  <AlertStrip
                    key={`${conflict.port}-${conflict.sourceA}-${conflict.sourceB}-${idx}`}
                    variant="conflict"
                    right={
                      target ? (
                        <div className="flex flex-wrap items-center gap-2">
                          {target.canOverride && (
                            <Button
                              size="sm"
                              variant="primary"
                              disabled={isExecutingQueue}
                              onClick={() =>
                                updateQueuePortOverride(
                                  target.item.id,
                                  target.originalPort,
                                  conflict.suggestedPort
                                )
                              }
                            >
                              {tr("Alternatif Port Ata (:{0})", conflict.suggestedPort)}
                            </Button>
                          )}
                          <Button
                            size="sm"
                            disabled={isExecutingQueue}
                            onClick={() => removeFromQueue(target.item.id)}
                          >
                            {target.canOverride
                              ? tr("Kuyruktan Çıkar")
                              : tr("Kuyruktan Çıkar: {0}", tr(target.item.name))}
                          </Button>
                        </div>
                      ) : undefined
                    }
                  >
                    <AlertIcon
                      size={15}
                      className="shrink-0 text-status-err"
                    />
                    <div className="min-w-0 text-[12.5px] text-ink">
                      <div className="font-semibold text-status-err">
                        {tr("Port :{0} çakışması tespit edildi", conflict.port)}
                      </div>
                      <div className="font-mono text-[11px] text-ink-secondary">
                        {conflict.sourceA} ↔ {conflict.sourceB} — {" "}
                        {target && !target.canOverride
                          ? tr("{0} bu portu sabit kullanır, değiştirilemez.", tr(target.item.name))
                          : tr("Çakışmalar çözülmeden plan çalıştırılamaz.")}
                      </div>
                    </div>
                  </AlertStrip>
                );
              })}
            </div>
          )}

          <div className="grid grid-cols-2 gap-px overflow-hidden rounded-[2px] border border-hairline bg-hairline lg:grid-cols-4">
            <div className="bg-card px-3.5 py-2.5">
              <div className="font-sans text-[11.5px] text-ink-muted">
                {tr("Adım sayısı")}
              </div>
              <div className="mt-1 font-mono text-[18px] font-bold tabular-nums text-ink">
                {dryRunPlan?.steps.length ?? queue.length}
              </div>
            </div>
            <div className="bg-card px-3.5 py-2.5">
              <div className="font-sans text-[11.5px] text-ink-muted">
                {tr("Tahmini min. RAM")}
              </div>
              <div className="mt-1 font-mono text-[18px] font-bold tabular-nums text-ink">
                {dryRunPlan?.totalMinRamMb ?? 0} MB
              </div>
            </div>
            <div className="bg-card px-3.5 py-2.5">
              <div className="font-sans text-[11.5px] text-ink-muted">
                {tr("Açılacak portlar")}
              </div>
              <div className="mt-1 truncate font-mono text-[13px] font-semibold tabular-nums text-ink">
                {dryRunPlan && dryRunPlan.openPorts.length > 0
                  ? dryRunPlan.openPorts.map((p) => `:${p}`).join(", ")
                  : tr("Yok")}
              </div>
            </div>
            <div className="bg-card px-3.5 py-2.5">
              <div className="font-sans text-[11.5px] text-ink-muted">
                {tr("Çakışma denetimi")}
              </div>
              <div className="mt-1 flex items-center gap-2">
                <Led variant={hasConflicts ? "err" : "ok"} />
                <span
                  className={`font-mono text-[13px] font-bold ${
                    hasConflicts ? "text-status-err" : "text-status-ok"
                  }`}
                >
                  {hasConflicts ? tr("{0} çakışma", conflicts.length) : tr("Temiz")}
                </span>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
            <div className="flex flex-col gap-4 xl:col-span-7">
              <Panel>
                <PanelHeader
                  title={
                    <span className="inline-flex items-center gap-2">
                      <QueueIcon size={14} className="text-accent" />
                      <span>{tr("Kuyruktaki reçeteler")}</span>
                    </span>
                  }
                  right={
                    <Tag variant="accent">{tr("{0} reçete", queue.length)}</Tag>
                  }
                />
                <PanelBody>
                  <div className="flex flex-col divide-y divide-hairline rounded-[2px] border border-hairline">
                    {queue.map((item, idx) => (
                      <div
                        key={item.id}
                        className="flex flex-wrap items-center justify-between gap-3 bg-surface px-3.5 py-2.5"
                      >
                        <div className="flex min-w-0 flex-col gap-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="tabular-mono text-[11px] font-semibold text-ink-muted">
                              {String(idx + 1).padStart(2, "0")}
                            </span>
                            <span className="font-display text-[13.5px] font-bold text-ink">
                              {tr(item.name)}
                            </span>
                            <Tag variant="default">{item.recipeId}</Tag>
                            {item.injectedBySystem && (
                              <Tag variant="accent">{tr("Otomatik enjeksiyon")}</Tag>
                            )}
                          </div>
                          <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] text-ink-secondary">
                            <span>
                              {tr("Portlar: {0}", item.ports.length === 0
                                ? tr("Yok")
                                : item.ports
                                    .map((orig) => {
                                      const eff =
                                        item.portOverrides?.[orig] ?? orig;
                                      return eff !== orig
                                        ? `:${orig} -> :${eff}`
                                        : `:${orig}`;
                                    })
                                    .join(", "))}
                            </span>
                            {item.reason && <span>// {item.reason}</span>}
                          </div>
                        </div>
                        <Button
                          size="sm"
                          disabled={isExecutingQueue}
                          onClick={() => removeFromQueue(item.id)}
                        >
                          {tr("Kaldır")}
                        </Button>
                      </div>
                    ))}
                  </div>
                </PanelBody>
              </Panel>

              <Panel>
                <PanelHeader
                  title={
                    <span className="inline-flex items-center gap-2">
                      <CheckIcon size={14} className="text-status-ok" />
                      <span>{tr("Dry-run ön izleme (Bash planı)")}</span>
                    </span>
                  }
                  right={
                    <Tag variant={planLoading ? "warn" : "default"}>
                      {planLoading
                        ? tr("Plan hesaplanıyor...")
                        : tr("{0} adım", dryRunPlan?.steps.length ?? 0)}
                    </Tag>
                  }
                />
                <PanelBody>
                  <div className="flex flex-col gap-3">
                    {(dryRunPlan?.steps ?? []).map((step, idx) => (
                      <div
                        key={`${step.itemId}-${idx}`}
                        className="rounded-[2px] border border-hairline bg-surface"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-hairline px-3 py-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="tabular-mono text-[11px] font-bold text-ink-muted">
                              {tr("Adım {0}", String(idx + 1).padStart(2, "0"))}
                            </span>
                            <span className="font-display text-[13px] font-bold text-ink">
                              {trBackend(step.itemName)}
                            </span>
                            {step.injectedBySystem && (
                              <Tag variant="accent">{tr("Otomatik enjeksiyon")}</Tag>
                            )}
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            {step.ports.map((p) => (
                              <Tag key={p} variant="default">
                                :{p}
                              </Tag>
                            ))}
                            <Tag variant="default">{step.minRamMb} MB RAM</Tag>
                          </div>
                        </div>
                        <pre className="overflow-x-auto bg-card px-3 py-2.5 font-mono text-[11.5px] leading-[1.55] text-ink">
                          {[
                            ...step.commands.map((cmd) => `$ ${cmd}`),
                            ...(step.verifyCmd
                              ? [tr("# Doğrulama"), `$ ${step.verifyCmd}`]
                              : []),
                          ].join("\n")}
                        </pre>
                      </div>
                    ))}
                  </div>
                </PanelBody>
              </Panel>
            </div>

            <div className="xl:col-span-5">
              <LiveExecutionLogPanel
                installLogs={installLogs}
                isExecutingQueue={isExecutingQueue}
                hasLogErrors={hasLogErrors}
                hasLogWarnings={hasLogWarnings}
                wasCancelled={wasCancelled}
                executionStatusVariant={executionStatusVariant}
                executionStatusLabel={executionStatusLabel}
                logScrollRef={logScrollRef}
                onOpenDoctor={() => setActivePage("terminal")}
                onOpenOverview={() => setActivePage("overview")}
              />
            </div>
          </div>
        </>
      )}

      {queue.length === 0 && (installLogs.length > 0 || isExecutingQueue) && (
        <LiveExecutionLogPanel
          installLogs={installLogs}
          isExecutingQueue={isExecutingQueue}
          hasLogErrors={hasLogErrors}
          hasLogWarnings={hasLogWarnings}
          wasCancelled={wasCancelled}
          executionStatusVariant={executionStatusVariant}
          executionStatusLabel={executionStatusLabel}
          logScrollRef={logScrollRef}
          onOpenDoctor={() => setActivePage("terminal")}
          onOpenOverview={() => setActivePage("overview")}
        />
      )}
    </div>
  );
}

interface LiveExecutionLogPanelProps {
  installLogs: ReturnType<typeof useAppStore.getState>["installLogs"];
  isExecutingQueue: boolean;
  hasLogErrors: boolean;
  hasLogWarnings: boolean;
  wasCancelled: boolean;
  executionStatusVariant: "ok" | "warn" | "err" | "accent";
  executionStatusLabel: string;
  logScrollRef: RefObject<HTMLDivElement | null>;
  onOpenDoctor: () => void;
  onOpenOverview: () => void;
}

function LiveExecutionLogPanel({
  installLogs,
  isExecutingQueue,
  hasLogErrors,
  hasLogWarnings,
  wasCancelled,
  executionStatusVariant,
  executionStatusLabel,
  logScrollRef,
  onOpenDoctor,
  onOpenOverview,
}: LiveExecutionLogPanelProps) {
  return (
    <Panel>
      <PanelHeader
        title={
          <span className="inline-flex items-center gap-2">
            <TerminalIcon size={14} className="text-accent" />
            <span>{tr("Canlı kurulum akışı")}</span>
          </span>
        }
        right={
          <Tag variant={executionStatusVariant}>
            <Led variant={executionStatusVariant} />
            <span>{executionStatusLabel}</span>
          </Tag>
        }
      />
      <PanelBody className="flex flex-col gap-3">
        <div
          ref={logScrollRef}
          className="h-[360px] overflow-y-auto rounded-[2px] border border-term-border bg-term-bg p-3 font-mono text-[11.5px] leading-[1.6] text-term-ink"
        >
          {installLogs.length === 0 ? (
            <div className="text-ink-muted">
              {tr("$ # Plan hazır. Yürütmek için \"Planı Sunucuda Çalıştır\" düğmesini kullanın.")}
            </div>
          ) : (
            installLogs.map((ev, index) => {
              const levelClass =
                ev.level === "err"
                  ? "text-status-err"
                  : ev.level === "ok"
                    ? "text-status-ok"
                    : ev.level === "warn" || ev.level === "cancelled"
                      ? "text-status-warn"
                      : "text-term-ink";
              return (
                <div
                  key={`${ev.timestamp}-${ev.stepIndex}-${index}`}
                  className="flex gap-2 whitespace-pre-wrap break-words"
                >
                  <span className="shrink-0 opacity-60 tabular-nums">
                    [{ev.timestamp}]
                  </span>
                  <span className="shrink-0 opacity-75 tabular-nums">
                    [{ev.stepIndex}/{ev.totalSteps}]
                  </span>
                  <span className={`min-w-0 ${levelClass}`}>
                    {ev.itemName}: {ev.line}
                  </span>
                </div>
              );
            })
          )}
        </div>

        {hasLogErrors && (
          <AlertStrip
            variant="conflict"
            right={
              <Button size="sm" variant="primary" onClick={onOpenDoctor}>
                <span>{tr("Hata Doktoruna Gönder (05)")}</span>
                <ArrowRightIcon size={13} />
              </Button>
            }
          >
            <AlertIcon size={15} className="shrink-0 text-status-err" />
            <span className="text-[12px] font-semibold text-ink">
              {tr("Kurulum adımında hata tespit edildi. Son loglar AI Hata Doktoru tamponuna aktarıldı.")}
            </span>
          </AlertStrip>
        )}

        {!isExecutingQueue && installLogs.length > 0 && !hasLogErrors && (
          <AlertStrip
            variant={hasLogWarnings ? "warn" : "protected"}
            right={
              <Button size="sm" onClick={onOpenOverview}>
                {tr("Genel Bakışa Dön (01)")}
              </Button>
            }
          >
            {hasLogWarnings ? (
              <AlertIcon size={15} className="shrink-0 text-status-warn" />
            ) : (
              <CheckIcon size={15} className="shrink-0 text-status-ok" />
            )}
            <span className="text-[12px] text-ink">
              {wasCancelled
                ? tr("Kuyruk durduruldu. Tamamlanan adımlar sunucuda kaldı, kalanlar kuyrukta bekliyor.")
                : hasLogWarnings
                ? tr("Komutlar tamamlandı ancak bazı kurulumlar doğrulanamadı. Ayrıntılar yukarıdaki akışta.")
                : tr("Tüm adımlar tamamlandı ve sunucu envanteri güncellendi.")}
            </span>
          </AlertStrip>
        )}
      </PanelBody>
    </Panel>
  );
}
