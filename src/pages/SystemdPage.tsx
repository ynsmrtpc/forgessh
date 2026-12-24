import { PageHeader } from "../components/layout/PageHeader";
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
import { isTermuxServer } from "../lib/platform";
import type { SystemdAction, SystemdOverview, SystemdService } from "../lib/types";
import { useAppStore } from "../store/useAppStore";
import { localeTag, tr } from "../lib/tr";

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

export function SystemdPage() {
  const activeServerId = useAppStore((s) => s.activeServerId);
  const servers = useAppStore((s) => s.servers);
  const inventories = useAppStore((s) => s.inventories);
  const activeServer =
    servers.find((srv) => srv.id === activeServerId) ?? servers[0];
  const activeInventory = activeServer ? inventories[activeServer.id] : undefined;
  const isTermux = isTermuxServer(activeServer, activeInventory);

  if (isTermux) {
    return <TermuxServicesPage />;
  }

  return <LinuxSystemdPage />;
}

function LinuxSystemdPage() {
  const activeServerId = useAppStore((s) => s.activeServerId);
  const setActivePage = useAppStore((s) => s.setActivePage);
  const appendTerminalLog = useAppStore((s) => s.appendTerminalLog);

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
          : tr("Systemd servis listesi alınamadı.")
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
              : tr("Systemd servis listesi alınamadı.")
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
            : tr("{0} için journald kayıtları alınamadı.", unit)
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
            : tr("{0} servisi için \"{1}\" komutu uygulandı.", unit, action)
        );
        await fetchServices(activeServerId);
        if (logUnit === unit) {
          await fetchLogs(unit);
        }
      } catch (err) {
        setErrorMsg(
          err instanceof Error
            ? err.message
            : tr("{0} için \"{1}\" işlemi başarısız oldu.", unit, action)
        );
      } finally {
        setBusyKey(null);
      }
    },
    [activeServerId, busyKey, fetchLogs, fetchServices, logUnit]
  );

  const handleSendToDoctor = useCallback(() => {
    if (!logUnit) return;
    appendTerminalLog(tr("[SYSTEMD] {0} — journalctl -n 120 çıktısı", logUnit));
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
            title={tr("Systemd servisleri")}
            right={<Tag variant="warn">{tr("Sunucu seçili değil")}</Tag>}
          />
          <PanelBody className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
            <div className="flex items-start gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[2px] border border-hairline bg-surface text-ink-secondary">
                <ServerIcon size={18} />
              </div>
              <div className="space-y-1">
                <p className="font-sans text-[13px] font-semibold text-ink">
                  {tr("Aktif Sunucu Bağlantısı Gerekli")}
                </p>
                <p className="text-[12.5px] text-ink-secondary">
                  {tr("Systemd servislerini denetlemek ve journald günlüklerini incelemek için önce Sunucu Kasası üzerinden bir sunucu seçin veya yeni bir bağlantı ekleyin.")}
                </p>
              </div>
            </div>
            <Button
              variant="primary"
              onClick={() => setActivePage("vault")}
              className="shrink-0"
            >
              <span>{tr("06 / Kasa & Zırhlama")}</span>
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
      <PageHeader
        pageId="systemd"
        meta={
          overview?.fetchedAtIso ? (
            <span>
              {tr("Son tarama: {0}", new Date(overview.fetchedAtIso).toLocaleTimeString(localeTag()))}
            </span>
          ) : undefined
        }
      >
        <Button
          variant="default"
          size="md"
          disabled={loading}
          onClick={() => void fetchServices(activeServerId)}
        >
          <RefreshIcon size={14} className={loading ? "animate-spin" : ""} />
          <span>{loading ? tr("Yenileniyor...") : tr("Yenile")}</span>
        </Button>
      </PageHeader>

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
              {tr("Hatalıları Filtrele")}
            </Button>
          }
        >
          <AlertIcon size={15} className="shrink-0 text-status-err" />
          <span className="text-[12.5px] font-medium text-ink">
            <strong className="font-mono tabular-nums">{counts.failed}</strong>{" "}{tr("servis şu anda")}{" "}<span className="font-mono">failed</span>{" "}{tr("durumunda. Servis kayıtlarını inceleyip yeniden başlatmanız önerilir.")}
          </span>
        </AlertStrip>
      )}

      {/* Hata veya İşlem Bildirimi */}
      {errorMsg && (
        <AlertStrip
          variant="conflict"
          right={
            <Button size="sm" onClick={() => setErrorMsg(null)}>
              {tr("Kapat")}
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
              {tr("Kapat")}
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
          title={tr("Servis envanteri")}
          right={
            <Tag variant="default" className="tabular-mono">
              {tr("{0} / {1} birim", filteredServices.length, counts.total)}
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
              placeholder={tr("Servis adı veya açıklama ara (örn. nginx, ssh)...")}
              aria-label={tr("Servis ara")}
              className="w-full rounded-[2px] border border-hairline bg-card px-2.5 py-1.5 font-mono text-[12px] text-ink placeholder:text-ink-secondary focus:border-accent focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: "all", label: tr("Tümü"), count: counts.total },
                { id: "active", label: tr("Çalışan"), count: counts.active },
                { id: "failed", label: tr("Hatalı"), count: counts.failed },
                { id: "stopped", label: tr("Durdurulmuş"), count: counts.stopped },
              ] as const
            ).map((item) => {
              const selected = statusFilter === item.id;
              return (
                <Button
                  key={item.id}
                  size="sm"
                  variant={selected ? "hard" : "quiet"}
                  onClick={() => setStatusFilter(item.id)}
                >
                  <span>{item.label}</span>
                  <span className="font-mono text-[10.5px] opacity-80 tabular-nums">
                    {item.count}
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
              <tr className="border-b border-hairline font-sans text-[11.5px] font-semibold text-ink-secondary">
                <th className="px-3 py-2.5">{tr("Servis Adı")}</th>
                <th className="px-3 py-2.5">{tr("Durum")}</th>
                <th className="px-3 py-2.5">{tr("Açıklama")}</th>
                <th className="px-3 py-2.5 text-right">{tr("Aksiyonlar")}</th>
              </tr>
            </thead>
            <tbody className="text-[12.5px]">
              {loading && services.length === 0 ? (
                <tr>
                  <td
                    colSpan={4}
                    className="px-4 py-8 text-center font-mono text-[12px] text-ink-secondary"
                  >
                    {tr("Systemd birimleri sorgulanıyor...")}
                  </td>
                </tr>
              ) : filteredServices.length === 0 ? (
                <tr>
                  <td
                    colSpan={4}
                    className="px-4 py-8 text-center font-mono text-[12px] text-ink-secondary"
                  >
                    {tr("Filtre kriterlerine uyan systemd servisi bulunamadı.")}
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
                      <td className="px-3 py-2.5 font-mono text-[12px] font-semibold text-ink tabular-mono">
                        {svc.unit}
                      </td>
                      <td className="px-3 py-2.5">
                        <span className="inline-flex items-center gap-2 whitespace-nowrap font-mono text-[12px] text-ink-secondary">
                          <Led variant={getLedVariant(svc.activeState)} />
                          {svc.activeState}/{svc.subState}
                        </span>
                      </td>
                      <td className="max-w-md px-3 py-2.5 text-[12px] text-ink-secondary">
                        <span className="line-clamp-2">
                          {svc.description || "—"}
                        </span>
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="flex flex-wrap items-center justify-end gap-0.5 xl:flex-nowrap">
                          {isRunning ? (
                            <Button
                              size="sm"
                              variant="quiet"
                              disabled={busyKey !== null}
                              onClick={() => void handleAction(svc.unit, "stop")}
                            >
                              {busyKey === `${svc.unit}:stop`
                                ? tr("Durduruluyor...")
                                : tr("Durdur")}
                            </Button>
                          ) : (
                            <Button
                              size="sm"
                              variant="default"
                              disabled={busyKey !== null}
                              onClick={() =>
                                void handleAction(svc.unit, "start")
                              }
                            >
                              {busyKey === `${svc.unit}:start`
                                ? tr("Başlatılıyor...")
                                : tr("Başlat")}
                            </Button>
                          )}

                          <Button
                            size="sm"
                            variant="quiet"
                            disabled={busyKey !== null}
                            onClick={() =>
                              void handleAction(svc.unit, "restart")
                            }
                          >
                            {busyKey === `${svc.unit}:restart`
                              ? tr("Yeniden...")
                              : tr("Yeniden Başlat")}
                          </Button>

                          <Button
                            size="sm"
                            variant="quiet"
                            disabled={busyKey !== null}
                            onClick={() =>
                              void handleAction(svc.unit, "reload")
                            }
                          >
                            {busyKey === `${svc.unit}:reload`
                              ? tr("Yükleniyor...")
                              : "Reload"}
                          </Button>

                          <Button
                            size="sm"
                            variant={isSelectedForLogs ? "hard" : "quiet"}
                            disabled={isUnitBusy}
                            onClick={() => void fetchLogs(svc.unit)}
                          >
                            {tr("Loglar")}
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
        <Panel>
          <PanelHeader
            title={
              <span className="flex items-center gap-2">
                <TerminalIcon size={14} />
                <span>{tr("Journald log kuyusu")}</span>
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
                  <span>{tr("Yenile")}</span>
                </Button>
                <Button
                  size="sm"
                  variant="primary"
                  disabled={logLoading || !logContent.trim()}
                  onClick={handleSendToDoctor}
                >
                  <span>{tr("Hata Doktoruna Gönder (05) →")}</span>
                </Button>
                <Button
                  size="sm"
                  onClick={() => {
                    setLogUnit(null);
                    setLogContent("");
                    setLogError(null);
                  }}
                >
                  {tr("Kapat")}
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
                {tr("Journald kayıtları okunuyor...")}
              </div>
            ) : (
              <pre className="max-h-96 overflow-auto border-0 bg-term-bg p-4 font-mono text-[11.5px] leading-[1.55] text-term-ink whitespace-pre-wrap break-words">
                {logContent.trim()
                  ? logContent
                  : tr("Bu birim için son 120 satırda journald kaydı bulunamadı.")}
              </pre>
            )}
          </PanelBody>
        </Panel>
      )}
    </div>
  );
}
