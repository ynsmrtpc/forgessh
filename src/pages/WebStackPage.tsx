import { PageHeader } from "../components/layout/PageHeader";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertIcon,
  AlertStrip,
  ArrowRightIcon,
  Button,
  GlobeIcon,
  Led,
  Panel,
  PanelBody,
  PanelHeader,
  RefreshIcon,
  ServerIcon,
  Tag,
} from "../components/ui";
import { AaPanelConfigPanel } from "../components/webstack/AaPanelConfigPanel";
import { AppsTab } from "../components/webstack/AppsTab";
import { DatabasesTab } from "../components/webstack/DatabasesTab";
import {
  extractErrorMessage,
  formatAccessMode,
  formatDbEngine,
} from "../components/webstack/format";
import { SitesTab } from "../components/webstack/SitesTab";
import { SslFtpTab } from "../components/webstack/SslFtpTab";
import { ipcWebGetOverview } from "../lib/ipc";
import { isTermuxServer } from "../lib/platform";
import type { AaPanelInfo, WebStackOverview } from "../lib/types";
import { useAppStore } from "../store/useAppStore";
import { tr } from "../lib/tr";

type WebTabId = "sites" | "databases" | "ssl" | "apps";

export function WebStackPage() {
  const servers = useAppStore((s) => s.servers);
  const activeServerId = useAppStore((s) => s.activeServerId);
  const inventories = useAppStore((s) => s.inventories);
  const setActivePage = useAppStore((s) => s.setActivePage);

  const activeServer =
    servers.find((srv) => srv.id === activeServerId) ?? servers[0];
  const serverId = activeServer?.id ?? "";
  const activeInventory = serverId ? inventories[serverId] : undefined;
  const isTermux = isTermuxServer(activeServer, activeInventory);

  const [overview, setOverview] = useState<WebStackOverview | null>(null);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<WebTabId>("sites");

  const reqIdRef = useRef(0);
  const serverIdRef = useRef(serverId);

  useEffect(() => {
    serverIdRef.current = serverId;
  }, [serverId]);

  const loadOverview = useCallback(
    async (targetId: string) => {
      if (!targetId) return;
      const reqId = ++reqIdRef.current;
      setLoading(true);
      setErrorMsg(null);
      try {
        const srv = useAppStore
          .getState()
          .servers.find((s) => s.id === targetId);
        const inv = useAppStore.getState().inventories[targetId];
        const data = await ipcWebGetOverview(targetId, {
          isTermux: isTermuxServer(srv, inv),
          host: srv?.host,
          name: srv?.name,
          aapanelApiConfigured: srv?.aapanelApiConfigured,
        });
        if (reqIdRef.current !== reqId || serverIdRef.current !== targetId) {
          return;
        }
        setOverview(data);
      } catch (err) {
        if (reqIdRef.current !== reqId || serverIdRef.current !== targetId) {
          return;
        }
        setErrorMsg(
          extractErrorMessage(err, tr("Web & veritabanı envanteri alınamadı."))
        );
      } finally {
        if (reqIdRef.current === reqId) {
          setLoading(false);
        }
      }
    },
    []
  );

  useEffect(() => {
    reqIdRef.current += 1;
    serverIdRef.current = serverId;
    setOverview(null);
    setErrorMsg(null);
    setNoticeMsg(null);
    setLoading(false);
    setActiveTab("sites");

    if (!serverId) return;
    void loadOverview(serverId);

    return () => {
      reqIdRef.current += 1;
    };
  }, [serverId, loadOverview]);

  const refreshActiveServer = useCallback(async () => {
    if (!serverIdRef.current) return;
    await loadOverview(serverIdRef.current);
  }, [loadOverview]);

  const handleAaPanelUpdated = useCallback(
    async (_next: AaPanelInfo, notice: string) => {
      setNoticeMsg(notice);
      setErrorMsg(null);
      await refreshActiveServer();
    },
    [refreshActiveServer]
  );

  const expiringSslCount = useMemo(() => {
    if (!overview) return 0;
    return overview.sslCerts.filter(
      (c) => c.daysLeft !== null && c.daysLeft !== undefined && c.daysLeft <= 14
    ).length;
  }, [overview]);

  const pageTitle = isTermux ? tr("Siteler, DB & PM2") : tr("Web & Veritabanı");

  if (!activeServer) {
    return (
      <div className="flex flex-col gap-4">
        <Panel>
          <PanelHeader
            title={pageTitle}
            right={<Tag variant="warn">{tr("Sunucu seçili değil")}</Tag>}
          />
          <PanelBody className="flex flex-col items-start gap-4 py-6">
            <div className="flex items-center gap-2.5 text-ink">
              <ServerIcon size={17} className="text-accent" />
              <span className="font-sans text-[14px] font-semibold">
                {tr("Aktif Sunucu Seçilmedi")}
              </span>
            </div>
            <p className="max-w-[540px] text-[13px] text-ink-secondary">
              {tr("Web sitelerini, veritabanlarını, SSL sertifikalarını, aaPanel tünelini veya PM2 uygulamalarını yönetmek için önce Sunucu Kasası üzerinden bir sunucu ekleyin veya seçin.")}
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

  const showAaPanelPanel = Boolean(
    overview && (overview.aapanel?.detected || overview.provider === "aapanel")
  );
  const sslTabCount =
    (overview?.sslCerts.length ?? 0) + (overview?.ftpAccounts.length ?? 0);

  return (
    <div className="flex flex-col gap-4">
      {/* Üst Başlık */}
      <PageHeader
        pageId="webstack"
        meta={
          overview ? (
            <>
              <span>{overview.providerLabel}</span>
              {overview.webServer && <span>Web: {overview.webServer}</span>}
              {overview.dbEngine !== "unknown" && (
                <span>{tr("Veritabanı: {0}", formatDbEngine(overview.dbEngine))}</span>
              )}
              <span>PM2: {overview.pm2Installed ? tr("hazır") : "yok"}</span>
              <span>{formatAccessMode(overview.accessMode)}</span>
            </>
          ) : undefined
        }
      >
        <Button
          size="sm"
          disabled={loading}
          onClick={() => void refreshActiveServer()}
        >
          <RefreshIcon size={13} className={loading ? "animate-spin" : ""} />
          <span>{loading ? tr("Taranıyor...") : tr("Yenile")}</span>
        </Button>
      </PageHeader>

      {/* Hata & Bildirim Şeritleri */}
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

      {noticeMsg && !errorMsg && (
        <AlertStrip
          variant="protected"
          right={
            <Button size="sm" onClick={() => setNoticeMsg(null)}>
              {tr("Kapat")}
            </Button>
          }
        >
          <Led variant="ok" />
          <span className="font-mono text-[12px] text-ink">{noticeMsg}</span>
        </AlertStrip>
      )}

      {/* İlk Yükleme */}
      {loading && !overview && (
        <Panel>
          <PanelBody className="py-10 text-center font-mono text-[12px] text-ink-secondary">
            {tr("{0} üzerindeki web sunucusu, veritabanı, SSL ve PM2 envanteri taranıyor...", activeServer.name)}
          </PanelBody>
        </Panel>
      )}

      {/* Provider = none boş durumu */}
      {overview && overview.provider === "none" && (
        <Panel>
          <PanelHeader
            title={tr("Web yığını tespit edilmedi")}
            right={<Tag variant="warn">{tr("Kurulum gerekli")}</Tag>}
          />
          <PanelBody className="flex flex-col items-start gap-4 py-6">
            <div className="flex items-start gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[2px] border border-hard bg-surface text-ink-secondary">
                <GlobeIcon size={18} />
              </div>
              <div className="flex flex-col gap-1">
                <h2 className="font-sans text-[14px] font-semibold text-ink">
                  {tr("Nginx, Caddy, MariaDB, PM2 veya aaPanel bulunamadı")}
                </h2>
                <p className="max-w-[600px] text-[13px] leading-relaxed text-ink-secondary">
                  {tr("Bu sunucuda desteklenen bir web sunucusu veya kontrol paneli tespit edilmedi.")}{" "}<span className="font-mono">{tr("02 / Paket Kataloğu")}</span>{" "}{tr("üzerinden Nginx, Caddy, MariaDB/PostgreSQL, PM2 veya aaPanel kurulumunu kuyruğa ekleyebilirsiniz.")}
                </p>
              </div>
            </div>
            <Button variant="primary" onClick={() => setActivePage("catalog")}>
              <span>{tr("02 / Paket Kataloğu Sayfasına Git")}</span>
              <ArrowRightIcon size={14} />
            </Button>
          </PanelBody>
        </Panel>
      )}

      {/* Ana İçerik */}
      {overview && overview.provider !== "none" && (
        <>
          {/* aaPanel Tünel & API Paneli (yalnızca aaPanel tespit edildiğinde) */}
          {showAaPanelPanel && overview.aapanel && (
            <AaPanelConfigPanel
              serverId={serverId}
              info={overview.aapanel}
              onUpdated={(next, notice) => void handleAaPanelUpdated(next, notice)}
              onOpenFiles={() => setActivePage("files")}
            />
          )}

          {expiringSslCount > 0 && (
            <AlertStrip variant="warn">
              <AlertIcon size={15} className="shrink-0 text-status-warn" />
              <span className="text-[12.5px] text-ink">
                {tr("{0} SSL sertifikasının süresi 14 gün içinde doluyor.", expiringSslCount)}
              </span>
            </AlertStrip>
          )}

          {/* Sekme Çubuğu */}
          <div
            role="tablist"
            aria-label={tr("Web ve Veritabanı Sekmeleri")}
            className="flex flex-wrap gap-1 border-b border-hairline"
          >
            {(
              [
                { id: "sites", label: tr("Siteler"), count: overview.sites.length },
                {
                  id: "databases",
                  label: tr("Veritabanları"),
                  count: overview.databases.length,
                },
                {
                  id: "ssl",
                  label:
                    overview.provider === "aapanel" ||
                    overview.ftpAccounts.length > 0
                      ? "SSL & FTP"
                      : tr("SSL Sertifikaları"),
                  count: sslTabCount,
                },
                {
                  id: "apps",
                  label: tr("PM2 Uygulamaları"),
                  count: overview.pm2Apps.length,
                },
              ] as const
            ).map((tab) => {
              const selected = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => setActiveTab(tab.id)}
                  className={`inline-flex cursor-pointer items-center gap-2 -mb-px border-b-2 px-3 py-2 font-sans text-[12px] font-semibold transition-colors ${
                    selected
                      ? "border-b-accent text-ink"
                      : "border-b-transparent text-ink-secondary hover:text-ink"
                  }`}
                >
                  <span>{tab.label}</span>
                  <span className="tabular-mono text-[11px] text-ink-muted">
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Aktif Sekme İçeriği */}
          {activeTab === "sites" && (
            <SitesTab
              serverId={serverId}
              provider={overview.provider}
              sites={overview.sites}
              capabilities={overview.capabilities}
              onRefresh={refreshActiveServer}
              onNotice={(msg) => {
                setErrorMsg(null);
                setNoticeMsg(msg);
              }}
              onError={(msg) => {
                setNoticeMsg(null);
                setErrorMsg(msg);
              }}
            />
          )}

          {activeTab === "databases" && (
            <DatabasesTab
              serverId={serverId}
              dbEngine={overview.dbEngine}
              databases={overview.databases}
              capabilities={overview.capabilities}
              onRefresh={refreshActiveServer}
              onNotice={(msg) => {
                setErrorMsg(null);
                setNoticeMsg(msg);
              }}
              onError={(msg) => {
                setNoticeMsg(null);
                setErrorMsg(msg);
              }}
            />
          )}

          {activeTab === "ssl" && (
            <SslFtpTab
              serverId={serverId}
              provider={overview.provider}
              sslCerts={overview.sslCerts}
              ftpAccounts={overview.ftpAccounts}
              capabilities={overview.capabilities}
              onRefresh={refreshActiveServer}
              onNotice={(msg) => {
                setErrorMsg(null);
                setNoticeMsg(msg);
              }}
              onError={(msg) => {
                setNoticeMsg(null);
                setErrorMsg(msg);
              }}
            />
          )}

          {activeTab === "apps" && (
            <AppsTab
              serverId={serverId}
              pm2Installed={overview.pm2Installed}
              pm2Apps={overview.pm2Apps}
              capabilities={overview.capabilities}
              onRefresh={refreshActiveServer}
              onNotice={(msg) => {
                setErrorMsg(null);
                setNoticeMsg(msg);
              }}
              onError={(msg) => {
                setNoticeMsg(null);
                setErrorMsg(msg);
              }}
            />
          )}
        </>
      )}

      {/* Teknik Notlar (overview.notes) */}
      {overview && overview.notes.length > 0 && (
        <AlertStrip variant="protected">
          <div className="flex flex-col gap-1">
            <span className="font-sans text-[11.5px] font-semibold text-ink-muted">
              {tr("Teknik notlar")}
            </span>
            <ul className="space-y-0.5 font-mono text-[11px] text-ink-secondary">
              {overview.notes.map((note, idx) => (
                <li key={idx}>· {note}</li>
              ))}
            </ul>
          </div>
        </AlertStrip>
      )}
    </div>
  );
}
