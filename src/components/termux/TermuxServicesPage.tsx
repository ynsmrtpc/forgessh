import { useCallback, useEffect, useMemo, useRef, useState } from "react";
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
} from "../ui";
import {
  ipcTermuxListServices,
  ipcTermuxServiceAction,
  ipcTermuxServiceLogs,
} from "../../lib/ipc";
import { formatDurationSeconds, getVisibleNavItems } from "../../lib/platform";
import type {
  TermuxServiceAction,
  TermuxServiceInfo,
  TermuxServiceState,
  TermuxServicesResponse,
} from "../../lib/types";
import { useAppStore } from "../../store/useAppStore";

function getStateLedVariant(
  state: TermuxServiceState
): "ok" | "warn" | "err" | "accent" {
  if (state === "run") return "ok";
  if (state === "fail" || state === "warning") return "accent";
  return "warn";
}

function getStateTagVariant(
  state: TermuxServiceState
): "ok" | "warn" | "err" | "accent" | "default" {
  if (state === "run") return "ok";
  if (state === "fail") return "err";
  if (state === "warning") return "warn";
  if (state === "down" || state === "finish") return "default";
  return "default";
}

function getStateLabel(state: TermuxServiceState): string {
  switch (state) {
    case "run":
      return "ÇALIŞIYOR";
    case "down":
      return "DURDU";
    case "fail":
      return "HATA";
    case "finish":
      return "TAMAMLANDI";
    case "warning":
      return "UYARI";
    default:
      return "BİLİNMİYOR";
  }
}

export function TermuxServicesPage() {
  const activeServerId = useAppStore((s) => s.activeServerId);
  const servers = useAppStore((s) => s.servers);
  const setActivePage = useAppStore((s) => s.setActivePage);
  const appendTerminalLog = useAppStore((s) => s.appendTerminalLog);

  const activeServer = servers.find((s) => s.id === activeServerId);
  const serviceIndex =
    getVisibleNavItems(true).find((item) => item.id === "systemd")?.index ?? "09";

  const [data, setData] = useState<TermuxServicesResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [actionMsg, setActionMsg] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");

  const [logName, setLogName] = useState<string | null>(null);
  const [logPath, setLogPath] = useState("");
  const [logText, setLogText] = useState("");
  const [logLoading, setLogLoading] = useState(false);
  const [logError, setLogError] = useState<string | null>(null);

  const listReqIdRef = useRef(0);
  const logReqIdRef = useRef(0);
  const activeServerIdRef = useRef(activeServerId);

  useEffect(() => {
    activeServerIdRef.current = activeServerId;
  }, [activeServerId]);

  const fetchServices = useCallback(async (serverId: string) => {
    const reqId = ++listReqIdRef.current;
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await ipcTermuxListServices(serverId);
      if (listReqIdRef.current !== reqId || activeServerIdRef.current !== serverId) {
        return;
      }
      setData(res);
    } catch (err) {
      if (listReqIdRef.current !== reqId || activeServerIdRef.current !== serverId) {
        return;
      }
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Termux runit servis listesi alınamadı."
      );
    } finally {
      if (listReqIdRef.current === reqId) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    listReqIdRef.current += 1;
    logReqIdRef.current += 1;
    activeServerIdRef.current = activeServerId;
    setData(null);
    setErrorMsg(null);
    setActionMsg(null);
    setBusyKey(null);
    setLoading(false);
    setSearchQuery("");
    setLogName(null);
    setLogText("");
    setLogPath("");
    setLogError(null);
    setLogLoading(false);

    if (!activeServerId) return;
    void fetchServices(activeServerId);
    return () => {
      listReqIdRef.current += 1;
      logReqIdRef.current += 1;
    };
  }, [activeServerId, fetchServices]);

  const fetchLogs = useCallback(
    async (name: string) => {
      const targetId = activeServerId;
      if (!targetId) return;
      const reqId = ++logReqIdRef.current;
      setLogName(name);
      setLogLoading(true);
      setLogError(null);
      try {
        const res = await ipcTermuxServiceLogs(targetId, name, 200);
        if (logReqIdRef.current !== reqId || activeServerIdRef.current !== targetId) {
          return;
        }
        setLogPath(res.path);
        setLogText(res.text);
        if (!res.ok && !res.text.trim()) {
          setLogError("Log dosyası okunamadı veya henüz oluşturulmamış.");
        }
      } catch (err) {
        if (logReqIdRef.current !== reqId || activeServerIdRef.current !== targetId) {
          return;
        }
        setLogError(
          err instanceof Error
            ? err.message
            : `${name} log dosyası alınamadı.`
        );
      } finally {
        if (logReqIdRef.current === reqId) {
          setLogLoading(false);
        }
      }
    },
    [activeServerId]
  );

  const handleAction = useCallback(
    async (svc: TermuxServiceInfo, action: TermuxServiceAction) => {
      const targetId = activeServerId;
      if (!targetId || busyKey) return;
      const key = `${svc.name}:${action}`;
      setBusyKey(key);
      setErrorMsg(null);
      setActionMsg(null);
      try {
        const res = await ipcTermuxServiceAction(targetId, svc.name, action);
        if (activeServerIdRef.current !== targetId) return;
        if (!res.ok) {
          setErrorMsg(
            res.output?.trim() || `${svc.name} üzerinde "${action}" başarısız.`
          );
        } else {
          setActionMsg(
            res.output?.trim() || `${svc.name} için "${action}" uygulandı.`
          );
        }
        await fetchServices(targetId);
        if (activeServerIdRef.current === targetId && logName === svc.name) {
          await fetchLogs(svc.name);
        }
      } catch (err) {
        if (activeServerIdRef.current !== targetId) return;
        setErrorMsg(
          err instanceof Error
            ? err.message
            : `${svc.name} için "${action}" işlemi başarısız oldu.`
        );
      } finally {
        if (activeServerIdRef.current === targetId) {
          setBusyKey(null);
        }
      }
    },
    [activeServerId, busyKey, fetchLogs, fetchServices, logName]
  );

  const handleSendToDoctor = () => {
    if (!logName) return;
    appendTerminalLog(`[TERMUX-SV] ${logName} — ${logPath}`);
    const lines = logText
      .split(/\r?\n/)
      .map((l) => l.trimEnd())
      .filter((l) => l.length > 0)
      .slice(-48);
    for (const line of lines) {
      appendTerminalLog(line);
    }
    setActivePage("terminal");
  };

  const services = data?.services ?? [];
  const counts = useMemo(() => {
    let run = 0;
    let down = 0;
    let issue = 0;
    let autostart = 0;
    for (const s of services) {
      if (s.state === "run") run += 1;
      else if (s.state === "fail" || s.state === "warning") issue += 1;
      else down += 1;
      if (s.autostart) autostart += 1;
    }
    return { total: services.length, run, down, issue, autostart };
  }, [services]);

  const filteredServices = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return services;
    return services.filter((s) => s.name.toLowerCase().includes(q));
  }, [searchQuery, services]);

  if (!activeServerId) {
    return (
      <Panel>
        <PanelHeader
          title={`${serviceIndex} / TERMUX SERVİSLER (runit / sv)`}
          right={<Tag variant="warn">SUNUCU SEÇİLİ DEĞİL</Tag>}
        />
        <PanelBody className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-ink-secondary">
            <ServerIcon size={16} />
            <span className="text-[12.5px]">
              Önce Kasadan bir Termux sunucusu seçin.
            </span>
          </div>
          <Button variant="primary" onClick={() => setActivePage("vault")}>
            <span>Kasa & Cihaz</span>
            <ArrowRightIcon size={14} />
          </Button>
        </PanelBody>
      </Panel>
    );
  }

  return (
    <div className="space-y-4">
      {/* Başlık */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 space-y-0.5">
          <div className="font-mono text-[10.5px] uppercase tracking-[0.1em] text-ink-muted">
            {serviceIndex} / RUNIT SERVİS YÖNETİMİ
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-display text-[15px] font-bold uppercase tracking-[0.05em] text-ink">
              Termux Servisler (runit / sv)
            </h2>
            {activeServer && (
              <Tag variant="accent">
                TERMUX · {activeServer.name}
              </Tag>
            )}
          </div>
          <p className="font-mono text-[11px] text-ink-secondary">
            SVDIR: {data?.svDir || "$PREFIX/var/service"}
          </p>
        </div>

        <Button
          variant="default"
          disabled={loading}
          onClick={() => void fetchServices(activeServerId)}
        >
          <RefreshIcon size={14} className={loading ? "animate-spin" : ""} />
          <span>{loading ? "Yenileniyor..." : "Yenile"}</span>
        </Button>
      </div>

      {/* Kurulu değil uyarısı */}
      {data && !data.installed && (
        <AlertStrip variant="warn">
          <AlertIcon size={15} className="shrink-0 text-status-warn" />
          <div className="text-[12.5px] text-ink">
            <span className="font-semibold">termux-services kurulu değil:</span>{" "}
            <span className="text-ink-secondary">
              runit servis yönetimini etkinleştirmek için Termux terminalinde{" "}
              <code className="rounded-[2px] border border-hairline bg-surface px-1.5 py-[1px] font-mono text-[11.5px] text-ink">
                pkg install termux-services
              </code>{" "}
              çalıştırıp Termux oturumunu tamamen kapatıp yeniden açın.
            </span>
          </div>
        </AlertStrip>
      )}

      {/* Hata / Başarı Şeridi */}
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

      {/* 4'lü Metrik Izgarası */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-[2px] border border-hairline bg-card p-3">
          <div className="flex items-center justify-between gap-2">
            <span className="font-display text-[10.5px] font-bold uppercase tracking-[0.08em] text-ink-secondary">
              Toplam Servis
            </span>
            <Led variant="accent" />
          </div>
          <div className="mt-2 font-mono text-[22px] font-bold leading-none text-ink tabular-nums">
            {counts.total}
          </div>
          <div className="mt-1.5 font-mono text-[10.5px] text-ink-muted">
            RUNIT / SV
          </div>
        </div>

        <div className="rounded-[2px] border border-hairline bg-card p-3">
          <div className="flex items-center justify-between gap-2">
            <span className="font-display text-[10.5px] font-bold uppercase tracking-[0.08em] text-ink-secondary">
              Çalışıyor
            </span>
            <Led variant="ok" />
          </div>
          <div className="mt-2 font-mono text-[22px] font-bold leading-none text-status-ok tabular-nums">
            {counts.run}
          </div>
          <div className="mt-1.5 font-mono text-[10.5px] text-ink-muted">
            RUN
          </div>
        </div>

        <div className="rounded-[2px] border border-hairline bg-card p-3">
          <div className="flex items-center justify-between gap-2">
            <span className="font-display text-[10.5px] font-bold uppercase tracking-[0.08em] text-ink-secondary">
              Durdurulmuş
            </span>
            <Led variant="warn" />
          </div>
          <div className="mt-2 font-mono text-[22px] font-bold leading-none text-ink-secondary tabular-nums">
            {counts.down}
          </div>
          <div className="mt-1.5 font-mono text-[10.5px] text-ink-muted">
            DOWN / FINISH
          </div>
        </div>

        <div className="rounded-[2px] border border-hairline bg-card p-3">
          <div className="flex items-center justify-between gap-2">
            <span className="font-display text-[10.5px] font-bold uppercase tracking-[0.08em] text-ink-secondary">
              Otomatik Başlatma
            </span>
            <Led variant={counts.issue > 0 ? "accent" : "ok"} />
          </div>
          <div className="mt-2 font-mono text-[22px] font-bold leading-none text-ink tabular-nums">
            {counts.autostart}
          </div>
          <div className="mt-1.5 font-mono text-[10.5px] text-ink-muted">
            down DOSYASI YOK
          </div>
        </div>
      </div>

      {/* Servis Tablosu */}
      <Panel>
        <PanelHeader
          title="RUNIT SERVİS ENVANTERİ"
          right={
            <Tag variant="default" className="tabular-mono">
              {filteredServices.length} / {counts.total} SERVİS
            </Tag>
          }
        />

        <div className="flex items-center justify-between gap-3 border-b border-hairline bg-surface px-[14px] py-2.5">
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Servis adı ara (örn. sshd, nginx, php-fpm)..."
            aria-label="Termux servisi ara"
            className="w-full max-w-sm rounded-[2px] border border-hairline bg-card px-2.5 py-1.5 font-mono text-[12px] text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none"
          />
          <span className="hidden font-mono text-[10.5px] text-ink-muted sm:inline">
            Otomatik = $SVDIR/&lt;servis&gt;/down dosyasını ekler/siler
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className="border-b border-hairline bg-surface font-display text-[10.5px] font-bold uppercase tracking-[0.08em] text-ink-secondary">
                <th className="w-10 px-3 py-2.5 text-center">LED</th>
                <th className="px-3 py-2.5">Servis</th>
                <th className="px-3 py-2.5">Durum</th>
                <th className="px-3 py-2.5">PID</th>
                <th className="px-3 py-2.5">Süre</th>
                <th className="px-3 py-2.5">Otomatik</th>
                <th className="px-3 py-2.5 text-right">Aksiyonlar</th>
              </tr>
            </thead>
            <tbody className="text-[12.5px]">
              {loading && !data ? (
                <tr>
                  <td
                    colSpan={7}
                    className="px-4 py-8 text-center font-mono text-[12px] text-ink-secondary"
                  >
                    Termux servisleri sorgulanıyor...
                  </td>
                </tr>
              ) : filteredServices.length === 0 ? (
                <tr>
                  <td
                    colSpan={7}
                    className="px-4 py-8 text-center font-mono text-[12px] text-ink-secondary"
                  >
                    {data?.installed === false
                      ? "termux-services dizini bulunamadı."
                      : "Görüntülenecek runit servisi bulunamadı."}
                  </td>
                </tr>
              ) : (
                filteredServices.map((svc) => {
                  const isRunning = svc.state === "run";
                  const isSelectedForLog = logName === svc.name;
                  return (
                    <tr
                      key={svc.name}
                      className={`border-b border-hairline transition-colors last:border-b-0 hover:bg-hover ${
                        isSelectedForLog ? "bg-surface" : ""
                      }`}
                    >
                      <td className="px-3 py-2.5 text-center">
                        <Led variant={getStateLedVariant(svc.state)} />
                      </td>
                      <td className="px-3 py-2.5 font-mono text-[12px] font-semibold text-ink">
                        {svc.name}
                      </td>
                      <td className="px-3 py-2.5">
                        <Tag variant={getStateTagVariant(svc.state)}>
                          {getStateLabel(svc.state)}
                        </Tag>
                      </td>
                      <td className="px-3 py-2.5 tabular-mono text-[12px] text-ink-secondary">
                        {svc.pid ?? "—"}
                      </td>
                      <td className="px-3 py-2.5 tabular-mono text-[12px] text-ink-secondary">
                        {formatDurationSeconds(svc.sinceSeconds)}
                      </td>
                      <td className="px-3 py-2.5">
                        <Button
                          size="sm"
                          variant={svc.autostart ? "hard" : "default"}
                          disabled={busyKey !== null}
                          onClick={() =>
                            void handleAction(
                              svc,
                              svc.autostart ? "disable" : "enable"
                            )
                          }
                        >
                          {svc.autostart ? "AÇIK" : "KAPALI"}
                        </Button>
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="flex flex-wrap items-center justify-end gap-1.5">
                          {isRunning ? (
                            <Button
                              size="sm"
                              disabled={busyKey !== null}
                              onClick={() => void handleAction(svc, "stop")}
                            >
                              {busyKey === `${svc.name}:stop`
                                ? "Durduruluyor..."
                                : "Durdur"}
                            </Button>
                          ) : (
                            <Button
                              size="sm"
                              variant="primary"
                              disabled={busyKey !== null}
                              onClick={() => void handleAction(svc, "start")}
                            >
                              {busyKey === `${svc.name}:start`
                                ? "Başlatılıyor..."
                                : "Başlat"}
                            </Button>
                          )}

                          <Button
                            size="sm"
                            disabled={busyKey !== null}
                            onClick={() => void handleAction(svc, "restart")}
                          >
                            Yeniden Başlat
                          </Button>

                          {svc.name === "nginx" && (
                            <Button
                              size="sm"
                              disabled={busyKey !== null}
                              onClick={() => void handleAction(svc, "reload")}
                            >
                              Reload
                            </Button>
                          )}

                          <Button
                            size="sm"
                            variant={isSelectedForLog ? "hard" : "default"}
                            onClick={() => void fetchLogs(svc.name)}
                          >
                            Log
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

      {/* runit Log Kuyusu */}
      {logName && (
        <Panel className="border-hard">
          <PanelHeader
            title={
              <span className="flex items-center gap-2">
                <TerminalIcon size={14} />
                <span>SV LOG KUYUSU</span>
                <Tag variant="accent">{logName}</Tag>
              </span>
            }
            right={
              <div className="flex flex-wrap items-center gap-1.5">
                <Button
                  size="sm"
                  disabled={logLoading}
                  onClick={() => void fetchLogs(logName)}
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
                  disabled={logLoading || !logText.trim()}
                  onClick={handleSendToDoctor}
                >
                  <span>Hata Doktoruna Gönder</span>
                  <ArrowRightIcon size={13} />
                </Button>
                <Button
                  size="sm"
                  onClick={() => {
                    setLogName(null);
                    setLogText("");
                    setLogPath("");
                    setLogError(null);
                  }}
                >
                  Kapat
                </Button>
              </div>
            }
          />
          <PanelBody className="p-0">
            <div className="border-b border-term-border bg-term-bg px-3.5 py-2 font-mono text-[11px] text-term-muted">
              {logPath || `$PREFIX/var/log/sv/${logName}/current`}
            </div>
            {logError && !logText ? (
              <div className="bg-term-bg p-4 font-mono text-[12px] text-status-err">
                {logError}
              </div>
            ) : logLoading && !logText ? (
              <div className="bg-term-bg p-4 font-mono text-[12px] text-term-ink">
                Servis logları okunuyor...
              </div>
            ) : (
              <pre className="max-h-96 overflow-auto whitespace-pre-wrap break-words bg-term-bg p-4 font-mono text-[11.5px] leading-[1.55] text-term-ink">
                {logText.trim()
                  ? logText
                  : "Bu servis için henüz log kaydı bulunmuyor."}
              </pre>
            )}
          </PanelBody>
        </Panel>
      )}
    </div>
  );
}
