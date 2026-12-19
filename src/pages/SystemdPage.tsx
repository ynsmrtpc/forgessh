import { useCallback, useEffect, useMemo, useState } from "react";
import { TermuxServicesPage } from "../components/termux/TermuxServicesPage";
import {
  AlertIcon,
  AlertStrip,
  ArrowRightIcon,
  Button,
  Led,
  Panel,
  PanelBody,
  PanelHeader,
  RefreshIcon,
  ServerIcon,
  Tag,
  TerminalIcon,
} from "../components/ui";
import { ipcSystemdAction, ipcSystemdList, ipcSystemdLogs } from "../lib/ipc";
import { getVisibleNavItems, isTermuxServer } from "../lib/platform";
import type { SystemdAction, SystemdOverview, SystemdService } from "../lib/types";
import { useAppStore } from "../store/useAppStore";

type StatusFilter = "all" | "active" | "failed" | "stopped";

function getServiceCategory(service: SystemdService): Exclude<StatusFilter, "all"> {
  if (service.activeState === "active") return "active";
  if (service.activeState === "failed") return "failed";
  return "stopped";
}

function getLedVariant(activeState: string): "ok" | "err" | "warn" {
  if (activeState === "active") return "ok";
  if (activeState === "failed") return "err";
  return "warn";
}

function getStatusTagVariant(activeState: string): "ok" | "err" | "warn" {
  if (activeState === "active") return "ok";
  if (activeState === "failed") return "err";
  return "warn";
}

export function SystemdPage() {
  const activeServerId = useAppStore((s) => s.activeServerId);
  const servers = useAppStore((s) => s.servers);
  const inventories = useAppStore((s) => s.inventories);
  const activeServer =
    servers.find((s) => s.id === activeServerId) ?? servers[0];
  const activeInventory = activeServer ? inventories[activeServer.id] : undefined;
  const isTermux = isTermuxServer(activeServer, activeInventory);

  if (isTermux) {
    return <TermuxServicesPage />;
  }

  return <LinuxSystemdPage />;
}

function LinuxSystemdPage() {
  const activeServerId = useAppStore((s) => s.activeServerId);
  const servers = useAppStore((s) => s.servers);
  const setActivePage = useAppStore((s) => s.setActivePage);
  const appendTerminalLog = useAppStore((s) => s.appendTerminalLog);

  const activeServer = servers.find((s) => s.id === activeServerId);
  const systemdIndex =
    getVisibleNavItems(false).find((item) => item.id === "systemd")?.index ?? "10";

  const [overview, setOverview] = useState<SystemdOverview | null>(null);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [actionMsg, setActionMsg] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const [logUnit, setLogUnit] = useState<string | null>(null);
  const [logContent, setLogContent] = useState<string>("");
  const [logLoading, setLogLoading] = useState(false);
  const [logError, setLogError] = useState<string | null>(null);

  const fetchServices = useCallback(async (serverId: string) => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const data = await ipcSystemdList(serverId);
      setOverview(data);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Systemd servis listesi alınamadı."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    setOverview(null);
    setErrorMsg(null);
    setActionMsg(null);
    setSearchQuery("");
    setStatusFilter("all");
    setLogUnit(null);
    setLogContent("");
    setLogError(null);

    if (!activeServerId) return;

    let cancelled = false;
    setLoading(true);
    ipcSystemdList(activeServerId)
      .then((data) => {
        if (!cancelled) {
          setOverview(data);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setErrorMsg(
            err instanceof Error
              ? err.message
              : "Systemd servis listesi alınamadı."
          );
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [activeServerId]);

  const fetchLogs = useCallback(
    async (unit: string) => {
      if (!activeServerId) return;
      setLogUnit(unit);
      setLogLoading(true);
      setLogError(null);
      try {
        const output = await ipcSystemdLogs(activeServerId, unit, 120);
        setLogContent(output);
      } catch (err) {
        setLogError(
          err instanceof Error
            ? err.message
            : `${unit} için journald kayıtları alınamadı.`
        );
      } finally {
        setLogLoading(false);
      }
    },
    [activeServerId]
  );

  const handleAction = useCallback(
    async (unit: string, action: SystemdAction) => {
      if (!activeServerId || busyKey) return;
      const key = `${unit}:${action}`;
      setBusyKey(key);
      setErrorMsg(null);
      setActionMsg(null);
      try {
        const result = await ipcSystemdAction(activeServerId, unit, action);
        setActionMsg(
          result?.trim()
            ? `${unit} (${action}): ${result.trim()}`
            : `${unit} servisi için "${action}" komutu uygulandı.`
        );
        await fetchServices(activeServerId);
        if (logUnit === unit) {
          await fetchLogs(unit);
        }
      } catch (err) {
        setErrorMsg(
          err instanceof Error
            ? err.message
            : `${unit} için "${action}" işlemi başarısız oldu.`
        );
      } finally {
        setBusyKey(null);
      }
    },
    [activeServerId, busyKey, fetchLogs, fetchServices, logUnit]
  );

  const handleSendToDoctor = useCallback(() => {
    if (!logUnit) return;
    appendTerminalLog(`[SYSTEMD] ${logUnit} — journalctl -n 120 çıktısı`);
    const lines = logContent
      .split(/\r?\n/)
      .map((l) => l.trimEnd())
      .filter((l) => l.length > 0)
      .slice(-48);
    for (const line of lines) {
      appendTerminalLog(line);
    }
    setActivePage("terminal");
  }, [appendTerminalLog, logContent, logUnit, setActivePage]);

  const services = overview?.services ?? [];

  const counts = useMemo(() => {
    let active = 0;
    let failed = 0;
    let stopped = 0;
    for (const svc of services) {
      const cat = getServiceCategory(svc);
      if (cat === "active") active += 1;
      else if (cat === "failed") failed += 1;
      else stopped += 1;
    }
    return {
      total: services.length,
      active,
      failed,
      stopped,
    };
  }, [services]);

  const filteredServices = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return services.filter((svc) => {
      if (statusFilter !== "all" && getServiceCategory(svc) !== statusFilter) {
        return false;
      }
      if (!q) return true;
      return (
        svc.unit.toLowerCase().includes(q) ||
        svc.description.toLowerCase().includes(q) ||
        svc.subState.toLowerCase().includes(q)
      );
    });
  }, [searchQuery, services, statusFilter]);

  if (!activeServerId) {
    return (
      <div className="space-y-4">
        <Panel>
          <PanelHeader
            title={`${systemdIndex} / SYSTEMD SERVİS & JOURNALD LOG YÖNETİCİSİ`}
            right={<Tag variant="warn">SUNUCU SEÇİLİ DEĞİL</Tag>}
          />
          <PanelBody className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
            <div className="flex items-start gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[2px] border border-hairline bg-surface text-ink-secondary">
                <ServerIcon size={18} />
              </div>
              <div className="space-y-1">
                <p className="font-display text-[13px] font-bold uppercase tracking-[0.04em] text-ink">
                  Aktif Sunucu Bağlantısı Gerekli
                </p>
                <p className="text-[12.5px] text-ink-secondary">
                  Systemd servislerini denetlemek ve journald günlüklerini
                  incelemek için önce Sunucu Kasası üzerinden bir sunucu seçin
                  veya yeni bir bağlantı ekleyin.
                </p>
              </div>
            </div>
            <Button
              variant="primary"
              onClick={() => setActivePage("vault")}
              className="shrink-0"
            >
              <span>06 / Kasa & Zırhlama</span>
              <ArrowRightIcon size={14} />
            </Button>
          </PanelBody>
        </Panel>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Üst Başlık & Yenile Aksiyonu */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 space-y-0.5">
          <div className="font-mono text-[10.5px] uppercase tracking-[0.1em] text-ink-muted">
            {systemdIndex} / SYSTEMD &amp; JOURNALD
          </div>
          <div className="flex items-center gap-2">
            <h2 className="font-display text-[15px] font-bold uppercase tracking-[0.05em] text-ink">
              Systemd Servis Denetimi
            </h2>
            {activeServer && (
              <Tag variant="default" className="tabular-mono">
                {activeServer.name} ({activeServer.host})
              </Tag>
            )}
          </div>
          <p className="font-mono text-[11px] text-ink-secondary tabular-nums">
            {overview?.fetchedAtIso
              ? `SON TARAMA: ${new Date(overview.fetchedAtIso).toLocaleString("tr-TR")}`
              : "SERVİS DURUMU VE JOURNALD KAYITLARI"}
          </p>
        </div>

        <Button
          variant="default"
          size="md"
          disabled={loading}
          onClick={() => void fetchServices(activeServerId)}
        >
          <RefreshIcon size={14} className={loading ? "animate-spin" : ""} />
          <span>{loading ? "Yenileniyor..." : "Yenile"}</span>
        </Button>
      </div>

      {/* 4'lü Endüstriyel Metrik Izgarası */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="min-w-0 overflow-hidden rounded-[2px] border border-hairline bg-card p-3">
          <div className="flex items-center justify-between gap-2">
            <span className="truncate font-display text-[10.5px] font-bold uppercase tracking-[0.08em] text-ink-secondary">
              Toplam Servis
            </span>
            <Led variant="accent" />
          </div>
          <div className="mt-2 font-mono text-[22px] font-bold leading-none text-ink tabular-nums">
            {counts.total}
          </div>
          <div className="mt-1.5 truncate font-mono text-[10.5px] text-ink-secondary">
            UNIT / SYSTEMCTL
          </div>
        </div>

        <div className="min-w-0 overflow-hidden rounded-[2px] border border-hairline bg-card p-3">
          <div className="flex items-center justify-between gap-2">
            <span className="truncate font-display text-[10.5px] font-bold uppercase tracking-[0.08em] text-ink-secondary">
              Çalışan
            </span>
            <Led variant="ok" />
          </div>
          <div className="mt-2 font-mono text-[22px] font-bold leading-none text-status-ok tabular-nums">
            {counts.active}
          </div>
          <div className="mt-1.5 truncate font-mono text-[10.5px] text-ink-secondary">
            ACTIVE STATE
          </div>
        </div>

        <div className="min-w-0 overflow-hidden rounded-[2px] border border-hairline bg-card p-3">
          <div className="flex items-center justify-between gap-2">
            <span className="truncate font-display text-[10.5px] font-bold uppercase tracking-[0.08em] text-ink-secondary">
              Hatalı
            </span>
            <Led variant="err" />
          </div>
          <div className="mt-2 font-mono text-[22px] font-bold leading-none text-status-err tabular-nums">
            {counts.failed}
          </div>
          <div className="mt-1.5 truncate font-mono text-[10.5px] text-ink-secondary">
            FAILED STATE
          </div>
        </div>

        <div className="min-w-0 overflow-hidden rounded-[2px] border border-hairline bg-card p-3">
          <div className="flex items-center justify-between gap-2">
            <span className="truncate font-display text-[10.5px] font-bold uppercase tracking-[0.08em] text-ink-secondary">
              Durdurulmuş
            </span>
            <Led variant="warn" />
          </div>
          <div className="mt-2 font-mono text-[22px] font-bold leading-none text-status-warn tabular-nums">
            {counts.stopped}
          </div>
          <div className="mt-1.5 truncate font-mono text-[10.5px] text-ink-secondary">
            INACTIVE / DİĞER
          </div>
        </div>
      </div>

      {/* Hatalı Servis Uyarı Şeridi */}
      {counts.failed > 0 && (
        <AlertStrip
          variant="conflict"
          right={
            <Button
              size="sm"
              variant={statusFilter === "failed" ? "hard" : "default"}
              onClick={() => setStatusFilter("failed")}
            >
              Hatalıları Filtrele
            </Button>
          }
        >
          <AlertIcon size={15} className="shrink-0 text-status-err" />
          <span className="text-[12.5px] font-medium text-ink">
            <strong className="font-mono tabular-nums">{counts.failed}</strong>{" "}
            servis şu anda <span className="font-mono">failed</span> durumunda.
            Servis kayıtlarını inceleyip yeniden başlatmanız önerilir.
          </span>
        </AlertStrip>
      )}

      {/* Hata veya İşlem Bildirimi */}
      {errorMsg && (
        <AlertStrip
          variant="conflict"
          right={
            <Button size="sm" onClick={() => setErrorMsg(null)}>
              Kapat
            </Button>
          }
        >
          <AlertIcon size={15} className="shrink-0 text-status-err" />
          <span className="font-mono text-[12px] text-ink">{errorMsg}</span>
        </AlertStrip>
      )}

      {actionMsg && !errorMsg && (
        <AlertStrip
          variant="protected"
          right={
            <Button size="sm" onClick={() => setActionMsg(null)}>
              Kapat
            </Button>
          }
        >
          <Led variant="ok" />
          <span className="font-mono text-[12px] text-ink">{actionMsg}</span>
        </AlertStrip>
      )}

      {/* Servis Tablosu Paneli */}
      <Panel>
        <PanelHeader
          title="SERVİS ENVANTERİ"
          right={
            <Tag variant="default" className="tabular-mono">
              {filteredServices.length} / {counts.total} BİRİM
            </Tag>
          }
        />

        {/* Arama ve Durum Filtresi Araç Çubuğu */}
        <div className="flex flex-col gap-3 border-b border-hairline bg-surface px-[14px] py-3 md:flex-row md:items-center md:justify-between">
          <div className="min-w-0 flex-1 md:max-w-sm">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Servis adı veya açıklama ara (örn. nginx, ssh)..."
              aria-label="Servis ara"
              className="w-full rounded-[2px] border border-hairline bg-card px-2.5 py-1.5 font-mono text-[12px] text-ink placeholder:text-ink-secondary focus:border-accent focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: "all", label: "Tümü", count: counts.total },
                { id: "active", label: "Çalışan", count: counts.active },
                { id: "failed", label: "Hatalı", count: counts.failed },
                { id: "stopped", label: "Durdurulmuş", count: counts.stopped },
              ] as const
            ).map((item) => {
              const selected = statusFilter === item.id;
              return (
                <Button
                  key={item.id}
                  size="sm"
                  variant={selected ? "hard" : "default"}
                  onClick={() => setStatusFilter(item.id)}
                >
                  <span>{item.label}</span>
                  <span className="font-mono text-[10.5px] opacity-80 tabular-nums">
                    [{item.count}]
                  </span>
                </Button>
              );
            })}
          </div>
        </div>

        {/* Tablo */}
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className="border-b border-hairline bg-surface font-display text-[10.5px] font-bold uppercase tracking-[0.08em] text-ink-secondary">
                <th className="w-10 px-3 py-2.5 text-center">LED</th>
                <th className="px-3 py-2.5">Servis Adı</th>
                <th className="px-3 py-2.5">Durum</th>
                <th className="px-3 py-2.5">Açıklama</th>
                <th className="px-3 py-2.5 text-right">Aksiyonlar</th>
              </tr>
            </thead>
            <tbody className="text-[12.5px]">
              {loading && services.length === 0 ? (
                <tr>
                  <td
                    colSpan={5}
                    className="px-4 py-8 text-center font-mono text-[12px] text-ink-secondary"
                  >
                    Systemd birimleri sorgulanıyor...
                  </td>
                </tr>
              ) : filteredServices.length === 0 ? (
                <tr>
                  <td
                    colSpan={5}
                    className="px-4 py-8 text-center font-mono text-[12px] text-ink-secondary"
                  >
                    Filtre kriterlerine uyan systemd servisi bulunamadı.
                  </td>
                </tr>
              ) : (
                filteredServices.map((svc) => {
                  const isRunning = svc.activeState === "active";
                  const isUnitBusy =
                    busyKey !== null && busyKey.startsWith(`${svc.unit}:`);
                  const isSelectedForLogs = logUnit === svc.unit;

                  return (
                    <tr
                      key={svc.unit}
                      className={`border-b border-hairline last:border-b-0 transition-colors hover:bg-hover ${
                        isSelectedForLogs ? "bg-surface" : ""
                      }`}
                    >
                      <td className="px-3 py-2.5 text-center">
                        <Led variant={getLedVariant(svc.activeState)} />
                      </td>
                      <td className="px-3 py-2.5 font-mono text-[12px] font-semibold text-ink tabular-mono">
                        {svc.unit}
                      </td>
                      <td className="px-3 py-2.5">
                        <Tag
                          variant={getStatusTagVariant(svc.activeState)}
                          className="tabular-mono"
                        >
                          {svc.activeState}/{svc.subState}
                        </Tag>
                      </td>
                      <td className="max-w-md px-3 py-2.5 text-[12px] text-ink-secondary">
                        <span className="line-clamp-2">
                          {svc.description || "—"}
                        </span>
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="flex flex-wrap items-center justify-end gap-1.5">
                          {isRunning ? (
                            <Button
                              size="sm"
                              disabled={busyKey !== null}
                              onClick={() => void handleAction(svc.unit, "stop")}
                            >
                              {busyKey === `${svc.unit}:stop`
                                ? "Durduruluyor..."
                                : "Durdur"}
                            </Button>
                          ) : (
                            <Button
                              size="sm"
                              variant="primary"
                              disabled={busyKey !== null}
                              onClick={() =>
                                void handleAction(svc.unit, "start")
                              }
                            >
                              {busyKey === `${svc.unit}:start`
                                ? "Başlatılıyor..."
                                : "Başlat"}
                            </Button>
                          )}

                          <Button
                            size="sm"
                            disabled={busyKey !== null}
                            onClick={() =>
                              void handleAction(svc.unit, "restart")
                            }
                          >
                            {busyKey === `${svc.unit}:restart`
                              ? "Yeniden..."
                              : "Yeniden Başlat"}
                          </Button>

                          <Button
                            size="sm"
                            disabled={busyKey !== null}
                            onClick={() =>
                              void handleAction(svc.unit, "reload")
                            }
                          >
                            {busyKey === `${svc.unit}:reload`
                              ? "Yükleniyor..."
                              : "Reload"}
                          </Button>

                          <Button
                            size="sm"
                            variant={isSelectedForLogs ? "hard" : "default"}
                            disabled={isUnitBusy}
                            onClick={() => void fetchLogs(svc.unit)}
                          >
                            Loglar
                          </Button>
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

      {/* Journald Log Kuyusu */}
      {logUnit && (
        <Panel className="border-hard">
          <PanelHeader
            title={
              <span className="flex items-center gap-2">
                <TerminalIcon size={14} />
                <span>JOURNALD LOG KUYUSU</span>
                <Tag variant="accent" className="tabular-mono">
                  {logUnit}
                </Tag>
              </span>
            }
            right={
              <div className="flex flex-wrap items-center gap-1.5">
                <Button
                  size="sm"
                  disabled={logLoading}
                  onClick={() => void fetchLogs(logUnit)}
                >
                  <RefreshIcon
                    size={13}
                    className={logLoading ? "animate-spin" : ""}
                  />
                  <span>Yenile</span>
                </Button>
                <Button
                  size="sm"
                  variant="primary"
                  disabled={logLoading || !logContent.trim()}
                  onClick={handleSendToDoctor}
                >
                  <span>Hata Doktoruna Gönder (05) →</span>
                </Button>
                <Button
                  size="sm"
                  onClick={() => {
                    setLogUnit(null);
                    setLogContent("");
                    setLogError(null);
                  }}
                >
                  Kapat
                </Button>
              </div>
            }
          />
          <PanelBody className="p-0">
            <div className="border-b border-term-border bg-term-bg px-3.5 py-2 font-mono text-[11px] text-term-ink opacity-80">
              $ journalctl -u {logUnit} -n 120 --no-pager
            </div>

            {logError ? (
              <div className="bg-term-bg p-4 font-mono text-[12px] text-status-err">
                {logError}
              </div>
            ) : logLoading && !logContent ? (
              <div className="bg-term-bg p-4 font-mono text-[12px] text-term-ink">
                Journald kayıtları okunuyor...
              </div>
            ) : (
              <pre className="max-h-96 overflow-auto border-0 bg-term-bg p-4 font-mono text-[11.5px] leading-[1.55] text-term-ink whitespace-pre-wrap break-words">
                {logContent.trim()
                  ? logContent
                  : "Bu birim için son 120 satırda journald kaydı bulunamadı."}
              </pre>
            )}
          </PanelBody>
        </Panel>
      )}
    </div>
  );
}
