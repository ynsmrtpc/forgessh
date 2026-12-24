import { PageHeader } from "../components/layout/PageHeader";
import { useEffect } from "react";
import { TermuxDevicePanel } from "../components/termux/TermuxDevicePanel";
import { UpdatesPanel } from "../components/UpdatesPanel";
import {
  AlertIcon,
  AlertStrip,
  ArrowRightIcon,
  Button,
  LockIcon,
  Panel,
  PanelBody,
  PanelHeader,
  PlusIcon,
  RefreshIcon,
  ServerIcon,
  Tag,
} from "../components/ui";
import { isTermuxServer, SWAP_INSTALL_STEPS } from "../lib/platform";
import { useAppStore } from "../store/useAppStore";
import { localeTag, tr, trBackend } from "../lib/tr";

const SWAP_RECIPE_ID = "system-swap-2g";

function clampPercent(used: number, total: number): number {
  if (!Number.isFinite(used) || !Number.isFinite(total) || total <= 0) {
    return 0;
  }
  return Math.max(0, Math.min(100, Math.round((used / total) * 100)));
}

function formatScannedAt(iso?: string): string {
  if (!iso) return tr("Tarama bekleniyor");
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return parsed.toLocaleString(localeTag(), {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
}

function getUsageBarColor(percent: number): string {
  if (percent >= 85) return "bg-status-err";
  if (percent >= 70) return "bg-status-warn";
  return "bg-ink-secondary";
}

function UsageBar({ percent }: { percent: number }) {
  return (
    <div className="h-[4px] w-full overflow-hidden rounded-[1px] bg-hover">
      <div
        className={`h-full transition-[width] duration-200 ${getUsageBarColor(percent)}`}
        style={{ width: `${percent}%` }}
      />
    </div>
  );
}

export function OverviewPage() {
  const servers = useAppStore((s) => s.servers);
  const activeServerId = useAppStore((s) => s.activeServerId);
  const inventories = useAppStore((s) => s.inventories);
  const inventoryErrors = useAppStore((s) => s.inventoryErrors);
  const hostKeyChanges = useAppStore((s) => s.hostKeyChanges);
  const scanningServerId = useAppStore((s) => s.scanningServerId);
  const refreshInventory = useAppStore((s) => s.refreshInventory);
  const setActivePage = useAppStore((s) => s.setActivePage);
  const queue = useAppStore((s) => s.queue);
  const addToQueue = useAppStore((s) => s.addToQueue);

  const server =
    servers.find((item) => item.id === activeServerId) ?? servers[0];
  const serverId = server?.id ?? "";
  const inventory = serverId ? inventories[serverId] : undefined;
  const inventoryError = serverId ? inventoryErrors[serverId] : undefined;
  const isScanning = serverId ? scanningServerId === serverId : false;

  useEffect(() => {
    if (!serverId || inventory || isScanning || inventoryError) {
      return;
    }
    void refreshInventory(serverId);
  }, [serverId, inventory, isScanning, inventoryError, refreshInventory]);

  if (!server) {
    return (
      <div className="flex flex-col gap-4">
        <PageHeader pageId="overview" />

        <Panel>
          <PanelHeader
            title={tr("İlk sunucunuzu ekleyin")}
            right={
              <span className="inline-flex items-center gap-1.5 font-mono text-[10.5px] text-ink-muted">
                <LockIcon size={12} />
                {tr("Yerel şifreli kasa")}
              </span>
            }
          />
          <PanelBody className="flex flex-col items-start gap-4 py-8">
            <div className="flex items-start gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[2px] border border-hard bg-surface text-ink-secondary">
                <ServerIcon size={18} />
              </div>
              <div className="flex flex-col gap-1">
                <h2 className="font-display text-[15px] font-bold text-ink">
                  {tr("Henüz sunucu yok")}
                </h2>
                <p className="max-w-[560px] text-[13px] leading-relaxed text-ink-secondary">
                  {tr("SSH anahtarınız veya parolanızla ilk sunucunuzu yerel şifreli kasaya ekleyin.")}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Button variant="primary" onClick={() => setActivePage("vault")}>
                <PlusIcon size={14} />
                <span>{tr("06 / Kasa & Zırhlama Sayfasına Git")}</span>
                <ArrowRightIcon size={14} />
              </Button>
              <span className="font-mono text-[11px] text-ink-muted">
                {tr("Ubuntu 22.04 / 24.04 · Debian 12 · Tahribatsız keşif")}
              </span>
            </div>
          </PanelBody>
        </Panel>
      </div>
    );
  }

  const osPrettyName = inventory?.osPrettyName ?? trBackend(server.osLabel);
  const kernel = inventory?.kernel ?? "—";
  const arch = inventory?.arch ?? server.arch;
  const scannedLabel = formatScannedAt(inventory?.scannedAtIso);

  const cpuCores = inventory?.cpuCores ?? null;
  const cpuUsage = inventory?.cpuUsagePct ?? null;
  const cpuPct = clampPercent(cpuUsage ?? 0, 100);

  const ramTotalMb = inventory?.ramTotalMb ?? server.ramTotalMb;
  const ramUsedMb = inventory?.ramUsedMb ?? 0;
  const ramPct = clampPercent(ramUsedMb, ramTotalMb);

  const swapTotalMb = inventory?.swapTotalMb ?? server.swapTotalMb;
  const swapUsedMb = inventory?.swapUsedMb ?? 0;
  const swapPct = clampPercent(swapUsedMb, swapTotalMb);

  const diskTotalGb = inventory?.diskTotalGb ?? 0;
  const diskUsedGb = inventory?.diskUsedGb ?? 0;
  const diskPct = clampPercent(diskUsedGb, diskTotalGb);

  const isTermux = isTermuxServer(server, inventory);
  const needsSwapWarning = !isTermux && ramTotalMb <= 2048 && swapTotalMb === 0;
  const swapQueued = queue.some((item) => item.recipeId === SWAP_RECIPE_ID);
  const portsUnavailable = Boolean(inventory?.portsUnavailable);

  const installedSoftware = inventory?.installedSoftware ?? [];
  const listeningPorts = inventory?.listeningPorts ?? [];

  const handleAddSwap = () => {
    addToQueue({
      id: SWAP_RECIPE_ID,
      recipeId: SWAP_RECIPE_ID,
      name: tr("2 GB Swap Dosyası (/swapfile)"),
      ports: [],
      customSteps: SWAP_INSTALL_STEPS,
      injectedBySystem: true,
      reason: tr("Düşük bellek koruması (RAM <= 2048 MB ve Swap = 0 MB)"),
    });
  };

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        pageId="overview"
        meta={
          <>
            <span>{osPrettyName}</span>
            <span className="tabular-nums">Kernel {kernel}</span>
            <span>{arch}</span>
            <span className="tabular-nums">{tr("Son tarama: {0}", scannedLabel)}</span>
          </>
        }
      >
        <Button
          size="sm"
          disabled={isScanning}
          title={tr("Salt-okunur tarama: mevcut servislere ve ayarlara dokunulmaz.")}
          onClick={() => void refreshInventory(server.id)}
        >
          <RefreshIcon size={13} className={isScanning ? "animate-spin" : ""} />
          {isScanning ? tr("Taranıyor...") : tr("Envanteri Yenile")}
        </Button>
      </PageHeader>

      {inventoryError && !hostKeyChanges[serverId] && (
        <AlertStrip
          variant="conflict"
          right={
            <Button
              size="sm"
              variant="default"
              disabled={isScanning}
              onClick={() => void refreshInventory(server.id)}
            >
              {tr("Tekrar Dene")}
            </Button>
          }
        >
          <AlertIcon size={16} className="shrink-0 text-status-err" />
          <div className="min-w-0 text-[12.5px] text-ink">
            <span className="font-semibold text-status-err">
              {tr("Sunucu Keşfi Başarısız:")}
            </span>{" "}
            <span className="font-mono text-[12px] text-ink-secondary">
              {inventoryError}
            </span>
          </div>
        </AlertStrip>
      )}

      {needsSwapWarning && (
        <AlertStrip
          variant="warn"
          right={
            <Button
              variant={swapQueued ? "default" : "primary"}
              size="sm"
              disabled={swapQueued}
              onClick={handleAddSwap}
            >
              <PlusIcon size={13} />
              {swapQueued
                ? tr("Kuyruğa Eklendi")
                : tr("2 GB Swap Ekle")}
            </Button>
          }
        >
          <AlertIcon size={16} className="text-status-warn" />
          <div className="min-w-0 text-[12.5px] text-ink">
            <span className="font-semibold">{tr("Düşük RAM:")}</span>{" "}{tr("{0} MB bellek var, swap yok. Kurulumlarda bellek taşmasını önlemek için swap önerilir.", ramTotalMb)}
          </div>
        </AlertStrip>
      )}

      <div className="grid grid-cols-1 gap-px overflow-hidden rounded-[2px] border border-hairline bg-hairline sm:grid-cols-2 lg:grid-cols-4">
        <div className="flex flex-col gap-2 bg-card p-3.5">
          <div className="flex items-baseline justify-between gap-2 text-[12px] text-ink-secondary">
            <span>CPU</span>
            <span className="tabular-nums text-ink-muted">{cpuCores !== null ? tr("{0} çekirdek", cpuCores) : "—"}</span>
          </div>
          <span className="tabular-mono text-[17px] font-semibold text-ink">
            {cpuUsage === null ? "—" : `%${cpuPct}`}
          </span>
          <UsageBar percent={cpuPct} />
        </div>
        <div className="flex flex-col gap-2 bg-card p-3.5">
          <div className="flex items-baseline justify-between gap-2 text-[12px] text-ink-secondary">
            <span>{tr("Bellek")}</span>
            <span className="tabular-nums text-ink-muted">%{ramPct}</span>
          </div>
          <span className="tabular-mono text-[17px] font-semibold text-ink">
            {ramUsedMb} / {ramTotalMb}{" "}
            <span className="text-[12px] font-normal text-ink-muted">MB</span>
          </span>
          <UsageBar percent={ramPct} />
        </div>
        <div className="flex flex-col gap-2 bg-card p-3.5">
          <div className="flex items-baseline justify-between gap-2 text-[12px] text-ink-secondary">
            <span>Swap</span>
            <span className="tabular-nums text-ink-muted">{swapTotalMb > 0
                ? `%${swapPct}`
                : isTermux
                  ? tr("Desteklenmiyor")
                  : tr("Yok")}</span>
          </div>
          <span className="tabular-mono text-[17px] font-semibold text-ink">
            {swapUsedMb} / {swapTotalMb}{" "}
            <span className="text-[12px] font-normal text-ink-muted">MB</span>
          </span>
          <UsageBar percent={swapPct} />
        </div>
        <div className="flex flex-col gap-2 bg-card p-3.5">
          <div className="flex items-baseline justify-between gap-2 text-[12px] text-ink-secondary">
            <span>Disk (/)</span>
            <span className="tabular-nums text-ink-muted">%{diskPct}</span>
          </div>
          <span className="tabular-mono text-[17px] font-semibold text-ink">
            {diskUsedGb} / {diskTotalGb}{" "}
            <span className="text-[12px] font-normal text-ink-muted">GB</span>
          </span>
          <UsageBar percent={diskPct} />
        </div>
      </div>

      {isTermux && (
        <TermuxDevicePanel serverId={server.id} serverName={server.name} />
      )}

      {!isTermux && inventory && (
        <UpdatesPanel serverId={server.id} scannedAt={inventory.scannedAtIso} />
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Panel>
          <PanelHeader
            title={tr("Kurulu yazılımlar")}
            right={
              <Tag variant="default">
                <span className="tabular-nums">{installedSoftware.length}</span>
              </Tag>
            }
          />
          <div className="overflow-x-auto">
            {installedSoftware.length === 0 ? (
              <div className="px-3.5 py-6 text-center text-[12.5px] text-ink-muted">
                {isScanning
                  ? tr("Kurulu yazılımlar taranıyor...")
                  : tr("Tespit edilen kurulu paket bulunmuyor.")}
              </div>
            ) : (
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="border-b border-hairline font-sans text-[11.5px] text-ink-muted">
                    <th className="px-3.5 py-2 font-semibold">{tr("Paket")}</th>
                    <th className="px-3.5 py-2 font-semibold">{tr("Sürüm")}</th>
                    <th aria-label={tr("Koruma")} />
                  </tr>
                </thead>
                <tbody className="divide-y divide-hairline text-[12.5px]">
                  {installedSoftware.map((sw) => (
                    <tr key={sw.recipeId} className="hover:bg-hover">
                      <td className="px-3.5 py-2.5 font-medium text-ink">
                        {sw.name}
                      </td>
                      <td className="px-3.5 py-2.5 tabular-mono text-[12px] text-ink-secondary">
                        {sw.version}
                      </td>
                      <td className="px-3.5 py-2.5 text-right">
                        {sw.protected && (
                          <span className="inline-flex items-center gap-1 text-[12px] text-ink-muted">
                            <LockIcon size={11} />
                            {tr("Korumalı")}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </Panel>

        <Panel>
          <PanelHeader
            title={tr("Dinlenen portlar")}
            right={
              <Tag variant={portsUnavailable ? "warn" : "default"}>
                {portsUnavailable ? (
                  tr("Kısıtlı")
                ) : (
                  <>
                    <span className="tabular-nums">{listeningPorts.length}</span>
                  </>
                )}
              </Tag>
            }
          />
          <div className="overflow-x-auto">
            {portsUnavailable ? (
              <div className="p-3.5">
                <AlertStrip variant="warn">
                  <AlertIcon size={15} className="shrink-0 text-status-warn" />
                  {isTermux ? (
                    <div className="text-[12px] text-ink">
                      <span className="font-semibold">
                        {tr("SELinux Port Okuma Kısıtı:")}
                      </span>{" "}
                      <span className="text-ink-secondary">
                        {tr("Android 10+ güvenlik politikası rootsuz oturumlarda")}{" "}
                        <span className="font-mono">/proc/net</span>{" "}{tr("okumasını engellediği için açık port listesi alınamıyor. Bu bir bağlantı hatası değildir.")}
                      </span>
                    </div>
                  ) : (
                    <div className="text-[12px] text-ink">
                      <span className="font-semibold">{tr("Port Listesi Alınamadı:")}</span>{" "}
                      <span className="text-ink-secondary">
                        <span className="font-mono">ss</span>{" "}{tr("komutu bulunamadı veya port listesi okunamadı.")}
                      </span>
                    </div>
                  )}
                </AlertStrip>
              </div>
            ) : listeningPorts.length === 0 ? (
              <div className="px-3.5 py-6 text-center text-[12.5px] text-ink-muted">
                {isScanning
                  ? tr("Dinlenen ağ portları taranıyor...")
                  : tr("Dinlenen açık port tespit edilmedi.")}
              </div>
            ) : (
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="border-b border-hairline font-sans text-[11.5px] text-ink-muted">
                    <th className="px-3.5 py-2 font-semibold">Port</th>
                    <th className="px-3.5 py-2 font-semibold">{tr("Protokol")}</th>
                    <th className="px-3.5 py-2 font-semibold">{tr("Bağlama adresi")}</th>
                    <th className="px-3.5 py-2 text-right font-semibold">
                      {tr("Süreç")}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-hairline text-[12.5px]">
                  {listeningPorts.map((lp) => (
                    <tr
                      key={`${lp.protocol}-${lp.bindAddress}-${lp.port}`}
                      className="hover:bg-hover"
                    >
                      <td className="px-3.5 py-2.5 tabular-mono font-semibold text-ink">
                        :{lp.port}
                      </td>
                      <td className="px-3.5 py-2.5">
                        <span className="text-[12px] text-ink-secondary">
                          {lp.protocol.toUpperCase()}
                        </span>
                      </td>
                      <td className="px-3.5 py-2.5 tabular-mono text-[12px] text-ink-secondary">
                        {lp.bindAddress}
                      </td>
                      <td className="px-3.5 py-2.5 text-right font-mono text-[12px] text-ink">
                        {lp.process}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </Panel>
      </div>
    </div>
  );
}
