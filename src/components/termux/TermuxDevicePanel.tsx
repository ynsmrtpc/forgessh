import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertIcon,
  AlertStrip,
  BatteryIcon,
  Button,
  Led,
  LockIcon,
  Panel,
  PanelBody,
  PanelHeader,
  RefreshIcon,
  SmartphoneIcon,
  Tag,
  WifiIcon,
} from "../ui";
import { ipcTermuxGetStatus, ipcTermuxSetWakeLock } from "../../lib/ipc";
import { formatAgeSeconds } from "../../lib/platform";
import type { TermuxDeviceStatus } from "../../lib/types";
import { tr } from "../../lib/tr";

export interface TermuxDevicePanelProps {
  serverId: string;
  serverName: string;
}

function formatTempC(temp?: number | null): string {
  if (temp === null || temp === undefined || !Number.isFinite(temp)) return "—";
  return `${temp.toFixed(1)} °C`;
}

function formatVoltage(voltage?: number | null): string {
  if (voltage === null || voltage === undefined || !Number.isFinite(voltage)) {
    return "—";
  }
  return voltage >= 1000 ? `${(voltage / 1000).toFixed(2)} V` : `${voltage} mV`;
}

function formatBatteryStatus(status?: string | null): string {
  if (!status) return tr("Bilinmiyor");
  const upper = status.toUpperCase();
  if (upper === "CHARGING") return tr("Şarj oluyor");
  if (upper === "DISCHARGING") return tr("Deşarj");
  if (upper === "FULL") return tr("Dolu");
  if (upper === "NOT_CHARGING") return tr("Şarj olmuyor");
  return upper;
}

function formatPlugged(plugged?: string | null): string {
  if (!plugged) return "—";
  const upper = plugged.toUpperCase();
  if (upper.includes("AC")) return tr("AC Adaptör");
  if (upper.includes("USB")) return "USB";
  if (upper.includes("WIRELESS")) return tr("Kablosuz");
  if (upper.includes("UNPLUGGED")) return tr("Pilde");
  return plugged;
}

export function TermuxDevicePanel({ serverId, serverName }: TermuxDevicePanelProps) {
  const [status, setStatus] = useState<TermuxDeviceStatus | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [wakeBusy, setWakeBusy] = useState(false);
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const statusReqIdRef = useRef(0);
  const activeServerIdRef = useRef(serverId);

  useEffect(() => {
    activeServerIdRef.current = serverId;
  }, [serverId]);

  const loadStatus = useCallback(async (targetId: string) => {
    const reqId = ++statusReqIdRef.current;
    setLoading(true);
    setError(null);
    try {
      const data = await ipcTermuxGetStatus(targetId);
      if (statusReqIdRef.current !== reqId || activeServerIdRef.current !== targetId) {
        return;
      }
      setStatus(data);
    } catch (err) {
      if (statusReqIdRef.current !== reqId || activeServerIdRef.current !== targetId) {
        return;
      }
      setError(
        err instanceof Error
          ? err.message
          : tr("Termux cihaz durumu alınamadı.")
      );
    } finally {
      if (statusReqIdRef.current === reqId) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    statusReqIdRef.current += 1;
    activeServerIdRef.current = serverId;
    setStatus(null);
    setError(null);
    setActionNotice(null);
    setWakeBusy(false);
    setLoading(false);
    if (!serverId) return;
    void loadStatus(serverId);
    return () => {
      statusReqIdRef.current += 1;
    };
  }, [serverId, loadStatus]);

  const handleWakeLock = async (enabled: boolean) => {
    const targetId = serverId;
    if (!targetId || wakeBusy) return;
    setWakeBusy(true);
    setError(null);
    setActionNotice(null);
    try {
      const res = await ipcTermuxSetWakeLock(targetId, enabled);
      if (activeServerIdRef.current !== targetId) return;
      if (!res.ok) {
        setError(res.output || tr("Wake-Lock işlemi başarısız oldu."));
      } else {
        setActionNotice(
          res.output?.trim() ||
            (enabled
              ? tr("Wake-Lock etkinleştirildi.")
              : tr("Wake-Lock kapatıldı."))
        );
        setStatus((prev) =>
          prev ? { ...prev, wakeLockLikelyActive: enabled } : prev
        );
      }
    } catch (err) {
      if (activeServerIdRef.current !== targetId) return;
      setError(
        err instanceof Error
          ? err.message
          : tr("Wake-Lock komutu çalıştırılamadı.")
      );
    } finally {
      if (activeServerIdRef.current === targetId) {
        setWakeBusy(false);
      }
    }
  };

  const battery = status?.battery ?? null;
  const wifi = status?.wifi ?? null;
  const batteryPct =
    battery?.percentage !== null && battery?.percentage !== undefined
      ? Math.max(0, Math.min(100, Math.round(battery.percentage)))
      : null;
  const batteryBarColor =
    batteryPct === null
      ? "bg-surface"
      : batteryPct <= 20
        ? "bg-status-err"
        : batteryPct <= 45
          ? "bg-status-warn"
          : "bg-status-ok";

  return (
    <Panel>
      <PanelHeader
        title={
          <span className="inline-flex items-center gap-2">
            <SmartphoneIcon size={14} className="text-accent" />
            <span>{tr("Termux cihaz, batarya & wake-lock")}</span>
          </span>
        }
        right={
          <div className="flex flex-wrap items-center gap-2">
            {status?.panelDetected && (
              <Tag variant="ok">
                <Led variant="ok" />
                <span>termux-panel (:8090)</span>
              </Tag>
            )}
            <Button
              size="sm"
              disabled={loading}
              onClick={() => void loadStatus(serverId)}
            >
              <RefreshIcon size={13} className={loading ? "animate-spin" : ""} />
              <span>{loading ? tr("Yenileniyor...") : tr("Cihazı Yenile")}</span>
            </Button>
          </div>
        }
      />

      <PanelBody className="flex flex-col gap-3">
        {error && (
          <AlertStrip
            variant="conflict"
            right={
              <Button size="sm" onClick={() => setError(null)}>
                {tr("Kapat")}
              </Button>
            }
          >
            <AlertIcon size={14} className="shrink-0 text-status-err" />
            <span className="font-mono text-[12px] text-ink">{error}</span>
          </AlertStrip>
        )}

        {actionNotice && !error && (
          <AlertStrip
            variant="protected"
            right={
              <Button size="sm" onClick={() => setActionNotice(null)}>
                {tr("Kapat")}
              </Button>
            }
          >
            <Led variant="ok" />
            <span className="font-mono text-[12px] text-ink">{actionNotice}</span>
          </AlertStrip>
        )}

        {status && !status.termuxApiAvailable && (
          <AlertStrip variant="warn">
            <AlertIcon size={14} className="shrink-0 text-status-warn" />
            <div className="text-[12px] text-ink">
              <span className="font-semibold">{tr("Termux:API algılanmadı:")}</span>{" "}
              <span className="text-ink-secondary">
                {tr("Canlı batarya ve Wi-Fi verileri için cihazda Termux:API uygulaması ve")}{" "}<span className="font-mono">pkg install termux-api</span>{" "}{tr("paketi kurulu olmalıdır.")}
              </span>
            </div>
          </AlertStrip>
        )}

        {status?.note && (
          <div className="rounded-[2px] border border-hairline bg-surface px-3 py-2 font-mono text-[11px] text-ink-secondary">
            {status.note}
          </div>
        )}

        {/* 3'lü Cihaz / Batarya / Wi-Fi Izgarası */}
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
          {/* Cihaz Kimliği */}
          <div className="flex flex-col gap-2 rounded-[2px] border border-hairline bg-surface p-3">
            <div className="flex items-center justify-between gap-2 border-b border-hairline pb-1.5">
              <span className="inline-flex items-center gap-1.5 font-sans text-[11.5px] font-semibold text-ink-secondary">
                <SmartphoneIcon size={13} />
                <span>{tr("Cihaz bilgisi")}</span>
              </span>
              <Tag variant="accent">Android</Tag>
            </div>
            <div className="flex flex-col gap-1.5 font-mono text-[11.5px]">
              <div className="flex justify-between gap-2">
                <span className="text-ink-muted">Model</span>
                <span className="truncate font-semibold text-ink">
                  {status?.deviceModel || serverName}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-ink-muted">Android</span>
                <span className="tabular-mono font-semibold text-ink">
                  {status?.androidVersion || "—"}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-ink-muted">Termux</span>
                <span className="tabular-mono font-semibold text-ink">
                  {status?.termuxVersion || "—"}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-ink-muted">$PREFIX</span>
                <span
                  className="truncate text-[10.5px] text-ink-secondary"
                  title={status?.prefixDir}
                >
                  {status?.prefixDir || "/data/data/com.termux/files/usr"}
                </span>
              </div>
            </div>
          </div>

          {/* Batarya */}
          <div className="flex flex-col gap-2 rounded-[2px] border border-hairline bg-surface p-3">
            <div className="flex items-center justify-between gap-2 border-b border-hairline pb-1.5">
              <span className="inline-flex items-center gap-1.5 font-sans text-[11.5px] font-semibold text-ink-secondary">
                <BatteryIcon size={13} />
                <span>{tr("Batarya")}</span>
              </span>
              <Tag
                variant={
                  batteryPct !== null && batteryPct <= 20
                    ? "err"
                    : battery?.status?.toUpperCase() === "CHARGING"
                      ? "ok"
                      : "default"
                }
              >
                {battery ? formatBatteryStatus(battery.status) : tr("Veri yok")}
              </Tag>
            </div>

            <div className="flex items-baseline justify-between gap-2">
              <span className="tabular-mono text-[20px] font-bold leading-none text-ink">
                {batteryPct !== null ? `%${batteryPct}` : "—"}
              </span>
              <span className="font-mono text-[10.5px] text-ink-muted">
                {battery ? formatAgeSeconds(battery.ageSeconds) : "bekleniyor"}
              </span>
            </div>

            <div className="h-[5px] w-full overflow-hidden rounded-[2px] border border-hairline bg-card">
              <div
                className={`h-full transition-[width] duration-200 ${batteryBarColor}`}
                style={{ width: `${batteryPct ?? 0}%` }}
              />
            </div>

            <div className="grid grid-cols-2 gap-x-2 gap-y-1 font-mono text-[11px]">
              <span className="text-ink-muted">{tr("Güç:")}</span>
              <span className="truncate text-right text-ink">
                {battery ? formatPlugged(battery.plugged) : "—"}
              </span>
              <span className="text-ink-muted">{tr("Sıcaklık:")}</span>
              <span className="tabular-mono text-right text-ink">
                {formatTempC(battery?.temperature)}
              </span>
              <span className="text-ink-muted">{tr("Voltaj:")}</span>
              <span className="tabular-mono text-right text-ink">
                {formatVoltage(battery?.voltage)}
              </span>
              <span className="text-ink-muted">{tr("Sağlık:")}</span>
              <span className="truncate text-right text-ink">
                {battery?.health || "—"}
              </span>
            </div>
          </div>

          {/* Wi-Fi */}
          <div className="flex flex-col gap-2 rounded-[2px] border border-hairline bg-surface p-3">
            <div className="flex items-center justify-between gap-2 border-b border-hairline pb-1.5">
              <span className="inline-flex items-center gap-1.5 font-sans text-[11.5px] font-semibold text-ink-secondary">
                <WifiIcon size={13} />
                <span>{tr("Wi-Fi & ağ")}</span>
              </span>
              <Tag variant={wifi?.ip ? "ok" : "default"}>
                {wifi?.ip ? tr("Bağlı") : tr("Veri yok")}
              </Tag>
            </div>

            <div className="flex flex-col gap-1.5 font-mono text-[11.5px]">
              <div className="flex justify-between gap-2">
                <span className="text-ink-muted">IP</span>
                <span className="tabular-mono font-semibold text-ink">
                  {wifi?.ip || "—"}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-ink-muted">SSID</span>
                <span className="truncate font-semibold text-ink">
                  {wifi?.ssid || "—"}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-ink-muted">{tr("Sinyal")}</span>
                <span className="tabular-mono text-ink">
                  {wifi?.rssi !== null && wifi?.rssi !== undefined
                    ? `${wifi.rssi} dBm`
                    : "—"}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-ink-muted">{tr("Bağlantı Hızı")}</span>
                <span className="tabular-mono text-ink">
                  {wifi?.linkSpeedMbps !== null && wifi?.linkSpeedMbps !== undefined
                    ? `${wifi.linkSpeedMbps} Mbps`
                    : "—"}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-ink-muted">{tr("Frekans")}</span>
                <span className="tabular-mono text-ink">
                  {wifi?.frequencyMhz !== null && wifi?.frequencyMhz !== undefined
                    ? `${wifi.frequencyMhz} MHz`
                    : "—"}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-ink-muted">{tr("Güncellik")}</span>
                <span className="text-ink-secondary">
                  {wifi ? formatAgeSeconds(wifi.ageSeconds) : "bekleniyor"}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Alt Durum & Wake-Lock Kontrol Şeridi */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-[2px] border border-hairline bg-surface px-3 py-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <Tag variant={status?.termuxServicesAvailable ? "ok" : "warn"}>
              <Led variant={status?.termuxServicesAvailable ? "ok" : "warn"} />
              <span>
                runit: {status?.termuxServicesAvailable ? tr("Hazır") : tr("Yok")}
              </span>
            </Tag>
            <Tag variant={status?.storageLinked ? "ok" : "default"}>
              <span>
                ~/storage: {status?.storageLinked ? tr("Bağlı") : tr("Bağlı değil")}
              </span>
            </Tag>
            <Tag
              variant={
                status?.wakeLockLikelyActive === true
                  ? "ok"
                  : status?.wakeLockLikelyActive === false
                    ? "warn"
                    : "default"
              }
            >
              <LockIcon size={10} />
              <span>
                Wake-Lock:{" "}
                {status?.wakeLockLikelyActive === true
                  ? tr("Aktif (tahmin)")
                  : status?.wakeLockLikelyActive === false
                    ? tr("Kapalı")
                    : tr("Bilinmiyor")}
              </span>
            </Tag>
            {status?.panelDetected && (
              <span className="font-mono text-[11px] text-ink-secondary">
                {tr("termux-panel algılandı (~/panel · :8090)")}
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              size="sm"
              variant="primary"
              disabled={wakeBusy || loading}
              onClick={() => void handleWakeLock(true)}
            >
              {wakeBusy ? tr("Uygulanıyor...") : tr("Wake-Lock Aç")}
            </Button>
            <Button
              size="sm"
              disabled={wakeBusy || loading}
              onClick={() => void handleWakeLock(false)}
            >
              {tr("Wake-Lock Kapat")}
            </Button>
          </div>
        </div>
      </PanelBody>
    </Panel>
  );
}
