import { useEffect } from "react";
import { TermuxDevicePanel } from "../components/termux/TermuxDevicePanel";
import {
  AlertIcon,
  AlertStrip,
  ArrowRightIcon,
  Button,
  Led,
  LockIcon,
  Panel,
  PanelBody,
  PanelHeader,
  PlusIcon,
  RefreshIcon,
  ServerIcon,
  ShieldIcon,
  Tag,
} from "../components/ui";
import { isTermuxServer } from "../lib/platform";
import { useAppStore } from "../store/useAppStore";

const SWAP_RECIPE_ID = "system-swap-2g";
const SWAP_INSTALL_STEPS = [
  "fallocate -l 2G /swapfile",
  "chmod 600 /swapfile",
  "mkswap /swapfile",
  "swapon /swapfile",
  "grep -q '/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab",
];

function clampPercent(used: number, total: number): number {
  if (!Number.isFinite(used) || !Number.isFinite(total) || total <= 0) {
    return 0;
  }
  return Math.max(0, Math.min(100, Math.round((used / total) * 100)));
}

function formatScannedAt(iso?: string): string {
  if (!iso) return "Tarama bekleniyor";
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return parsed.toLocaleString("tr-TR", {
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
  return "bg-status-ok";
}

export function OverviewPage() {
  const servers = useAppStore((s) => s.servers);
  const activeServerId = useAppStore((s) => s.activeServerId);
  const inventories = useAppStore((s) => s.inventories);
  const inventoryErrors = useAppStore((s) => s.inventoryErrors);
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
        <div className="flex flex-wrap items-end justify-between gap-3 border-b border-hairline pb-3">
          <div>
            <div className="font-mono text-[10.5px] uppercase tracking-[0.1em] text-ink-muted">
              01 / GENEL BAKIŞ & TAHRİBATSIZ ENVANTER
            </div>
            <h1 className="mt-0.5 font-display text-[20px] font-bold tracking-[-0.01em] text-ink">
              Sunucu Envanteri
            </h1>
          </div>
          <Tag variant="default">
            <Led variant="err" />
            SUNUCU YOK
          </Tag>
        </div>

        <Panel>
          <PanelHeader
            title="BOŞ ÇALIŞMA ALANI · İLK HEDEFİ EKLE"
            right={
              <span className="inline-flex items-center gap-1.5 font-mono text-[10.5px] text-ink-muted">
                <LockIcon size={12} />
                YEREL ŞİFRELİ KASA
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
                  İLK SUNUCU BAĞLANTISI BEKLENİYOR
                </h2>
                <p className="max-w-[560px] text-[13px] leading-relaxed text-ink-secondary">
                  Henüz kayıtlı sunucu yok — SSH anahtarınız veya parolanızla
                  ilk sunucunuzu yerel şifreli kasaya ekleyin.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Button variant="primary" onClick={() => setActivePage("vault")}>
                <PlusIcon size={14} />
                <span>06 / Kasa & Zırhlama Sayfasına Git</span>
                <ArrowRightIcon size={14} />
              </Button>
              <span className="font-mono text-[11px] text-ink-muted">
                Ubuntu 22.04 / 24.04 · Debian 12 · Tahribatsız keşif
              </span>
            </div>
          </PanelBody>
        </Panel>
      </div>
    );
  }

  const osPrettyName = inventory?.osPrettyName ?? server.osLabel;
  const kernel = inventory?.kernel ?? "—";
  const arch = inventory?.arch ?? server.arch;
  const scannedLabel = formatScannedAt(inventory?.scannedAtIso);

  const cpuCores = inventory?.cpuCores ?? null;
  const cpuPct = clampPercent(inventory?.cpuUsagePct ?? 0, 100);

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
      name: "2 GB Swap Dosyası (/swapfile)",
      ports: [],
      customSteps: SWAP_INSTALL_STEPS,
      injectedBySystem: true,
      reason: "Düşük bellek koruması (RAM <= 2048 MB ve Swap = 0 MB)",
    });
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-hairline pb-3">
        <div>
          <div className="font-mono text-[10.5px] uppercase tracking-[0.1em] text-ink-muted">
            01 / GENEL BAKIŞ & TAHRİBATSIZ ENVANTER
          </div>
          <h1 className="mt-0.5 font-display text-[20px] font-bold tracking-[-0.01em] text-ink">
            {server.name}
          </h1>
        </div>
        <div className="flex items-center gap-2">
          {isTermux && <Tag variant="accent">TERMUX</Tag>}
          <span className="tabular-mono text-[11px] text-ink-muted">
            {server.username}@{server.host}:{server.port}
          </span>
          <Tag variant={server.connected ? "ok" : "warn"}>
            <Led variant={server.connected ? "ok" : "warn"} />
            {server.connected ? "BAĞLI" : "HAZIRDA"}
          </Tag>
        </div>
      </div>

      <AlertStrip
        variant="protected"
        right={
          <Button
            size="sm"
            disabled={isScanning}
            onClick={() => void refreshInventory(server.id)}
          >
            <RefreshIcon
              size={13}
              className={isScanning ? "animate-spin" : ""}
            />
            {isScanning ? "Taranıyor..." : "Envanteri Yenile"}
          </Button>
        }
      >
        <ShieldIcon size={16} className="text-status-ok" />
        <div className="flex min-w-0 flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2 text-[12.5px] text-ink">
            <span className="font-semibold">Tahribatsız Salt-Okunur Keşif:</span>
            <span className="text-ink-secondary">
              Mevcut servislere ve yapılandırmalara müdahale edilmez.
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-[11px] text-ink-secondary">
            <span>
              OS: <strong className="text-ink">{osPrettyName}</strong>
            </span>
            <span>
              Kernel: <strong className="tabular-mono text-ink">{kernel}</strong>
            </span>
            <span>
              Mimari: <strong className="tabular-mono text-ink">{arch}</strong>
            </span>
            <span>
              Son Tarama:{" "}
              <strong className="tabular-mono text-ink">{scannedLabel}</strong>
            </span>
          </div>
        </div>
      </AlertStrip>

      {inventoryError && (
        <AlertStrip
          variant="conflict"
          right={
            <Button
              size="sm"
              variant="default"
              disabled={isScanning}
              onClick={() => void refreshInventory(server.id)}
            >
              Tekrar Dene
            </Button>
          }
        >
          <AlertIcon size={16} className="shrink-0 text-status-err" />
          <div className="min-w-0 text-[12.5px] text-ink">
            <span className="font-semibold text-status-err">
              Sunucu Keşfi Başarısız:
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
                ? "Kuyruğa Eklendi"
                : "2 GB Swap Oluşturmayı Kuyruğa Ekle"}
            </Button>
          }
        >
          <AlertIcon size={16} className="text-status-warn" />
          <div className="min-w-0 text-[12.5px] text-ink">
            <span className="font-semibold">Düşük RAM Uyarısı:</span> Seçili
            sunucu envanterinde{" "}
            <span className="tabular-mono font-semibold">{ramTotalMb} MB</span>{" "}
            RAM ve <span className="tabular-mono font-semibold">0 MB</span> Swap
            tespit edildi. Kurulumlarda bellek taşmasını (OOM) önlemek için
            <span className="tabular-mono"> /swapfile </span>önerilir.
          </div>
        </AlertStrip>
      )}

      <div className="grid grid-cols-1 rounded-[2px] border border-hairline bg-card sm:grid-cols-2 lg:grid-cols-4">
        <div className="flex flex-col justify-between gap-2.5 border-b border-hairline p-3.5 sm:border-r lg:border-b-0">
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-[10px] uppercase tracking-[0.08em] text-ink-muted">
              CPU KULLANIMI
            </span>
            <span className="tabular-mono text-[11px] font-semibold text-ink-secondary">
              {cpuCores !== null ? `${cpuCores} ÇEKİRDEK` : "—"}
            </span>
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <span className="tabular-mono text-[20px] font-bold text-ink">
              %{cpuPct}
            </span>
            <span className="font-mono text-[11px] text-ink-muted">
              {arch}
            </span>
          </div>
          <div className="h-[5px] w-full overflow-hidden rounded-[2px] border border-hairline bg-surface">
            <div
              className={`h-full transition-[width] duration-200 ${getUsageBarColor(cpuPct)}`}
              style={{ width: `${cpuPct}%` }}
            />
          </div>
        </div>

        <div className="flex flex-col justify-between gap-2.5 border-b border-hairline p-3.5 lg:border-r lg:border-b-0">
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-[10px] uppercase tracking-[0.08em] text-ink-muted">
              BELLEK (RAM)
            </span>
            <span className="tabular-mono text-[11px] font-semibold text-ink-secondary">
              %{ramPct}
            </span>
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <span className="tabular-mono text-[17px] font-bold text-ink">
              {ramUsedMb} / {ramTotalMb}{" "}
              <span className="text-[11px] font-normal text-ink-muted">MB</span>
            </span>
          </div>
          <div className="h-[5px] w-full overflow-hidden rounded-[2px] border border-hairline bg-surface">
            <div
              className={`h-full transition-[width] duration-200 ${getUsageBarColor(ramPct)}`}
              style={{ width: `${ramPct}%` }}
            />
          </div>
        </div>

        <div className="flex flex-col justify-between gap-2.5 border-b border-hairline p-3.5 sm:border-r sm:border-b-0">
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-[10px] uppercase tracking-[0.08em] text-ink-muted">
              SWAP ALANI
            </span>
            {swapTotalMb === 0 ? (
              <Tag variant={needsSwapWarning ? "warn" : "default"}>
                {isTermux ? "DESTEKLENMİYOR" : needsSwapWarning ? "SWAP YOK" : "PASİF"}
              </Tag>
            ) : (
              <Tag variant="ok">AKTİF</Tag>
            )}
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <span className="tabular-mono text-[17px] font-bold text-ink">
              {swapUsedMb} / {swapTotalMb}{" "}
              <span className="text-[11px] font-normal text-ink-muted">MB</span>
            </span>
            {swapTotalMb > 0 && (
              <span className="tabular-mono text-[11px] text-ink-muted">
                %{swapPct}
              </span>
            )}
          </div>
          <div className="h-[5px] w-full overflow-hidden rounded-[2px] border border-hairline bg-surface">
            <div
              className={`h-full transition-[width] duration-200 ${
                swapTotalMb === 0 ? "bg-surface" : getUsageBarColor(swapPct)
              }`}
              style={{ width: `${swapTotalMb === 0 ? 0 : swapPct}%` }}
            />
          </div>
        </div>

        <div className="flex flex-col justify-between gap-2.5 p-3.5">
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-[10px] uppercase tracking-[0.08em] text-ink-muted">
              DİSK ALANI (/)
            </span>
            <span className="tabular-mono text-[11px] font-semibold text-ink-secondary">
              %{diskPct}
            </span>
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <span className="tabular-mono text-[17px] font-bold text-ink">
              {diskUsedGb} / {diskTotalGb}{" "}
              <span className="text-[11px] font-normal text-ink-muted">GB</span>
            </span>
          </div>
          <div className="h-[5px] w-full overflow-hidden rounded-[2px] border border-hairline bg-surface">
            <div
              className={`h-full transition-[width] duration-200 ${getUsageBarColor(diskPct)}`}
              style={{ width: `${diskPct}%` }}
            />
          </div>
        </div>
      </div>

      {isTermux && (
        <TermuxDevicePanel serverId={server.id} serverName={server.name} />
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Panel>
          <PanelHeader
            title="TESPİT EDİLEN KURULU YAZILIMLAR"
            right={
              <Tag variant="default">
                <span className="tabular-mono">{installedSoftware.length}</span>{" "}
                PAKET
              </Tag>
            }
          />
          <div className="overflow-x-auto">
            {installedSoftware.length === 0 ? (
              <div className="px-3.5 py-6 text-center text-[12.5px] text-ink-muted">
                {isScanning
                  ? "Kurulu yazılımlar taranıyor..."
                  : "Tespit edilen kurulu paket bulunmuyor."}
              </div>
            ) : (
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="border-b border-hairline bg-surface font-mono text-[10px] uppercase tracking-[0.08em] text-ink-muted">
                    <th className="px-3.5 py-2 font-semibold">PAKET</th>
                    <th className="px-3.5 py-2 font-semibold">SÜRÜM</th>
                    <th className="px-3.5 py-2 text-right font-semibold">
                      DURUM
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-hairline text-[12.5px]">
                  {installedSoftware.map((sw) => (
                    <tr key={sw.recipeId} className="hover:bg-hover">
                      <td className="px-3.5 py-2.5 font-medium text-ink">
                        <div>{sw.name}</div>
                        <div className="font-mono text-[10.5px] text-ink-muted">
                          {sw.recipeId}
                        </div>
                      </td>
                      <td className="px-3.5 py-2.5 tabular-mono text-[12px] text-ink-secondary">
                        {sw.version}
                      </td>
                      <td className="px-3.5 py-2.5 text-right">
                        <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                          <Tag variant="ok">KURULU</Tag>
                          {sw.protected && (
                            <Tag variant="protected">
                              <LockIcon size={10} />
                              KORUMALI
                            </Tag>
                          )}
                        </div>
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
            title={
              isTermux
                ? "DİNLENEN AĞ PORTLARI"
                : "DİNLENEN AĞ PORTLARI (ss -tulpn)"
            }
            right={
              <Tag variant={portsUnavailable ? "warn" : "default"}>
                {portsUnavailable ? (
                  "KISITLI"
                ) : (
                  <>
                    <span className="tabular-mono">{listeningPorts.length}</span>{" "}
                    PORT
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
                        SELinux Port Okuma Kısıtı:
                      </span>{" "}
                      <span className="text-ink-secondary">
                        Android 10+ güvenlik politikası rootsuz oturumlarda{" "}
                        <span className="font-mono">/proc/net</span> okumasını
                        engellediği için açık port listesi alınamıyor. Bu bir
                        bağlantı hatası değildir.
                      </span>
                    </div>
                  ) : (
                    <div className="text-[12px] text-ink">
                      <span className="font-semibold">Port Listesi Alınamadı:</span>{" "}
                      <span className="text-ink-secondary">
                        <span className="font-mono">ss</span> komutu bulunamadı
                        veya port listesi okunamadı.
                      </span>
                    </div>
                  )}
                </AlertStrip>
              </div>
            ) : listeningPorts.length === 0 ? (
              <div className="px-3.5 py-6 text-center text-[12.5px] text-ink-muted">
                {isScanning
                  ? "Dinlenen ağ portları taranıyor..."
                  : "Dinlenen açık port tespit edilmedi."}
              </div>
            ) : (
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="border-b border-hairline bg-surface font-mono text-[10px] uppercase tracking-[0.08em] text-ink-muted">
                    <th className="px-3.5 py-2 font-semibold">PORT</th>
                    <th className="px-3.5 py-2 font-semibold">PROTOKOL</th>
                    <th className="px-3.5 py-2 font-semibold">BAĞLAMA ADRESİ</th>
                    <th className="px-3.5 py-2 text-right font-semibold">
                      SÜREÇ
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
                        <Tag variant="default">
                          {lp.protocol.toUpperCase()}
                        </Tag>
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
