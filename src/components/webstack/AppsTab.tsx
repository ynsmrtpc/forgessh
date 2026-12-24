import { useEffect, useRef, useState } from "react";
import {
  AlertStrip,
  Button,
  Led,
  Panel,
  PanelBody,
  PanelHeader,
  RefreshIcon,
  Tag,
  TerminalIcon,
} from "../ui";
import { ipcWebPm2Action, ipcWebPm2Logs } from "../../lib/ipc";
import { formatDurationSeconds } from "../../lib/platform";
import type { Pm2Action, Pm2AppItem, WebCapabilities } from "../../lib/types";
import {
  extractErrorMessage,
  formatBytesCompact,
  formatPm2Status,
} from "./format";
import { tr } from "../../lib/tr";

export interface AppsTabProps {
  serverId: string;
  pm2Installed: boolean;
  pm2Apps: Pm2AppItem[];
  capabilities: WebCapabilities;
  onRefresh: () => Promise<void>;
  onNotice: (msg: string) => void;
  onError: (msg: string) => void;
}

export function AppsTab({
  serverId,
  pm2Installed,
  pm2Apps,
  capabilities,
  onRefresh,
  onNotice,
  onError,
}: AppsTabProps) {
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [confirmDeleteName, setConfirmDeleteName] = useState<string | null>(null);

  const [logApp, setLogApp] = useState<string | null>(null);
  const [logPath, setLogPath] = useState("");
  const [logText, setLogText] = useState("");
  const [logLoading, setLogLoading] = useState(false);

  const logReqIdRef = useRef(0);
  const activeServerRef = useRef(serverId);

  useEffect(() => {
    activeServerRef.current = serverId;
    logReqIdRef.current += 1;
    setBusyKey(null);
    setConfirmDeleteName(null);
    setLogApp(null);
    setLogPath("");
    setLogText("");
    setLogLoading(false);
  }, [serverId]);

  const handleAction = async (app: Pm2AppItem, action: Pm2Action) => {
    const targetId = serverId;
    const key = `${app.name}:${action}`;
    setBusyKey(key);
    try {
      const res = await ipcWebPm2Action(targetId, app.name, action);
      if (activeServerRef.current !== targetId) return;
      if (!res.ok) {
        onError(res.message || tr("{0} üzerinde {1} başarısız.", app.name, action));
        return;
      }
      if (action === "delete") {
        setConfirmDeleteName(null);
        if (logApp === app.name) {
          setLogApp(null);
          setLogText("");
          setLogPath("");
        }
      }
      onNotice(res.message || tr("{0}: {1} tamamlandı.", app.name, action));
      await onRefresh();
    } catch (err) {
      if (activeServerRef.current !== targetId) return;
      onError(extractErrorMessage(err, tr("PM2 {0} işlemi başarısız.", action)));
    } finally {
      if (activeServerRef.current === targetId) {
        setBusyKey(null);
      }
    }
  };

  const fetchLogs = async (name: string) => {
    const targetServer = serverId;
    const reqId = ++logReqIdRef.current;
    setLogApp(name);
    setLogLoading(true);
    try {
      const res = await ipcWebPm2Logs(targetServer, name, 120);
      if (
        logReqIdRef.current !== reqId ||
        activeServerRef.current !== targetServer
      ) {
        return;
      }
      setLogPath(res.path);
      setLogText(res.content);
      if (!res.ok && !res.content.trim()) {
        onError(tr("{0} PM2 log çıktısı okunamadı.", name));
      }
    } catch (err) {
      if (
        logReqIdRef.current !== reqId ||
        activeServerRef.current !== targetServer
      ) {
        return;
      }
      onError(extractErrorMessage(err, tr("{0} PM2 logları alınamadı.", name)));
    } finally {
      if (logReqIdRef.current === reqId) {
        setLogLoading(false);
      }
    }
  };

  return (
    <div className="flex flex-col gap-3">
      {!pm2Installed && (
        <AlertStrip variant="warn">
          <div className="text-[12px] text-ink">
            <span className="font-semibold">{tr("PM2 algılanmadı:")}</span>{" "}
            <span className="text-ink-secondary">
              {tr("Node.js uygulama süreçlerini yönetmek için sunucuda")}{" "}
              <span className="font-mono">npm i -g pm2</span>{" "}{tr("kurulu olmalıdır.")}
            </span>
          </div>
        </AlertStrip>
      )}

      <Panel>
        <PanelHeader
          title={
            <span className="inline-flex items-center gap-2">
              <TerminalIcon size={14} className="text-ink-secondary" />
              <span>{tr("PM2 uygulama süreçleri")}</span>
            </span>
          }
          right={
            <Tag variant={pm2Installed ? "ok" : "default"} className="tabular-mono">
              {tr("{0} uygulama", pm2Apps.length)}
            </Tag>
          }
        />

        <div className="overflow-x-auto">
          {pm2Apps.length === 0 ? (
            <div className="px-4 py-8 text-center font-mono text-[12px] text-ink-muted">
              {pm2Installed
                ? tr("PM2 üzerinde kayıtlı uygulama bulunmuyor.")
                : tr("PM2 bu sunucuda kurulu değil.")}
            </div>
          ) : (
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-hairline font-sans text-[11.5px] text-ink-muted">
                  <th className="px-3 py-2 font-semibold">ID</th>
                  <th className="px-3 py-2 font-semibold">{tr("Uygulama")}</th>
                  <th className="px-3 py-2 font-semibold">{tr("Durum")}</th>
                  <th className="px-3 py-2 font-semibold">PID</th>
                  <th className="px-3 py-2 font-semibold">RAM</th>
                  <th className="px-3 py-2 font-semibold">CPU</th>
                  <th className="px-3 py-2 font-semibold">{tr("Süre")}</th>
                  <th className="px-3 py-2 font-semibold">{tr("Restart")}</th>
                  <th className="px-3 py-2 text-right font-semibold">
                    {tr("Aksiyon")}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline text-[12.5px]">
                {pm2Apps.map((app) => {
                  const st = formatPm2Status(app.status);
                  const isRunning =
                    app.status.toLowerCase() === "online" ||
                    app.status.toLowerCase() === "running";
                  const isConfirming = confirmDeleteName === app.name;
                  return (
                    <tr key={`${app.pmId}-${app.name}`} className="hover:bg-hover">
                      <td className="px-3 py-2.5 tabular-mono text-[11.5px] text-ink-muted">
                        #{app.pmId}
                      </td>
                      <td className="px-3 py-2.5 font-mono text-[12px] font-semibold text-ink">
                        {app.name}
                      </td>
                      <td className="px-3 py-2.5">
                        <Tag variant={st.tag}>
                          <Led variant={st.led} />
                          <span>{st.label}</span>
                        </Tag>
                      </td>
                      <td className="px-3 py-2.5 tabular-mono text-[12px] text-ink-secondary">
                        {app.pid ?? "—"}
                      </td>
                      <td className="px-3 py-2.5 tabular-mono text-[12px] text-ink-secondary">
                        {formatBytesCompact(app.memoryBytes)}
                      </td>
                      <td className="px-3 py-2.5 tabular-mono text-[12px] text-ink-secondary">
                        {app.cpuPercent !== null && app.cpuPercent !== undefined
                          ? `%${app.cpuPercent.toFixed(1)}`
                          : "—"}
                      </td>
                      <td className="px-3 py-2.5 tabular-mono text-[12px] text-ink-secondary">
                        {formatDurationSeconds(app.uptimeSeconds)}
                      </td>
                      <td className="px-3 py-2.5 tabular-mono text-[12px] text-ink-secondary">
                        {app.restarts ?? 0}
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="flex flex-wrap items-center justify-end gap-1.5">
                          {capabilities.canManagePm2 && (
                            <>
                              {isRunning ? (
                                <Button
                                  size="sm"
                                  variant="quiet"
                                  disabled={busyKey !== null}
                                  onClick={() => void handleAction(app, "stop")}
                                >
                                  {tr("Durdur")}
                                </Button>
                              ) : (
                                <Button
                                  size="sm"
                                  variant="default"
                                  disabled={busyKey !== null}
                                  onClick={() => void handleAction(app, "start")}
                                >
                                  {tr("Başlat")}
                                </Button>
                              )}

                              <Button
                                size="sm"
                                variant="quiet"
                                disabled={busyKey !== null}
                                onClick={() => void handleAction(app, "restart")}
                              >
                                {tr("Yeniden Başlat")}
                              </Button>

                              {!isConfirming ? (
                                <Button
                                  size="sm"
                                  variant="quiet"
                                  disabled={busyKey !== null}
                                  onClick={() => setConfirmDeleteName(app.name)}
                                >
                                  {tr("Sil")}
                                </Button>
                              ) : (
                                <div className="inline-flex items-center gap-1 rounded-[2px] border border-status-err bg-status-err-soft px-1.5 py-0.5">
                                  <Button
                                    size="sm"
                                    variant="primary"
                                    disabled={busyKey !== null}
                                    onClick={() => void handleAction(app, "delete")}
                                  >
                                    {tr("Onayla")}
                                  </Button>
                                  <Button
                                    size="sm"
                                    variant="quiet"
                                    disabled={busyKey !== null}
                                    onClick={() => setConfirmDeleteName(null)}
                                  >
                                    {tr("İptal")}
                                  </Button>
                                </div>
                              )}
                            </>
                          )}

                          <Button
                            size="sm"
                            variant={logApp === app.name ? "hard" : "default"}
                            onClick={() => void fetchLogs(app.name)}
                          >
                            Log
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </Panel>

      {logApp && (
        <Panel>
          <PanelHeader
            title={
              <span className="inline-flex items-center gap-2">
                <TerminalIcon size={14} />
                <span>{tr("PM2 log çıktısı")}</span>
                <Tag variant="accent">{logApp}</Tag>
              </span>
            }
            right={
              <div className="flex items-center gap-1.5">
                <Button
                  size="sm"
                  disabled={logLoading}
                  onClick={() => void fetchLogs(logApp)}
                >
                  <RefreshIcon
                    size={12}
                    className={logLoading ? "animate-spin" : ""}
                  />
                  <span>{tr("Yenile")}</span>
                </Button>
                <Button
                  size="sm"
                  onClick={() => {
                    setLogApp(null);
                    setLogText("");
                    setLogPath("");
                  }}
                >
                  {tr("Kapat")}
                </Button>
              </div>
            }
          />
          <PanelBody className="p-0">
            <div className="border-b border-term-border bg-term-bg px-3.5 py-2 font-mono text-[11px] text-term-muted">
              {logPath || `~/.pm2/logs/${logApp}-out.log`}
            </div>
            <pre className="max-h-80 overflow-auto whitespace-pre-wrap break-words bg-term-bg p-4 font-mono text-[11.5px] leading-[1.55] text-term-ink">
              {logLoading && !logText
                ? tr("PM2 logları okunuyor...")
                : logText.trim()
                  ? logText
                  : tr("Henüz log kaydı bulunmuyor.")}
            </pre>
          </PanelBody>
        </Panel>
      )}
    </div>
  );
}
