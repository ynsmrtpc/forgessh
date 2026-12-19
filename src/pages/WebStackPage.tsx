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
  getAccessModeVariant,
  getProviderShortLabel,
} from "../components/webstack/format";
import { SitesTab } from "../components/webstack/SitesTab";
import { SslFtpTab } from "../components/webstack/SslFtpTab";
import { ipcWebGetOverview } from "../lib/ipc";
import { getVisibleNavItems, isTermuxServer } from "../lib/platform";
import type { AaPanelInfo, WebStackOverview } from "../lib/types";
import { useAppStore } from "../store/useAppStore";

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
  const pageIndex =
    getVisibleNavItems(isTermux).find((item) => item.id === "webstack")?.index ??
    (isTermux ? "07" : "08");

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
          extractErrorMessage(err, "Web & veritabanı envanteri alınamadı.")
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

  const pageTitle = isTermux ? "Siteler, DB & PM2" : "Web & Veritabanı";
  const pageEyebrow = isTermux
    ? `${pageIndex} / TERMUX WEB, VERİTABANI & PM2`
    : `${pageIndex} / WEB, VERİTABANI, SSL & PM2`;

  if (!activeServer) {
    return (
      <div className="flex flex-col gap-4">
        <Panel>
          <PanelHeader
            title={`${pageIndex} / ${pageTitle.toUpperCase()}`}
            right={<Tag variant="warn">SUNUCU SEÇİLİ DEĞİL</Tag>}
          />
          <PanelBody className="flex flex-col items-start gap-4 py-6">
            <div className="flex items-center gap-2.5 text-ink">
              <ServerIcon size={17} className="text-accent" />
              <span className="font-display text-[14px] font-bold uppercase tracking-[0.04em]">
                Aktif Sunucu Seçilmedi
              </span>
            </div>
            <p className="max-w-[540px] text-[13px] text-ink-secondary">
              Web sitelerini, veritabanlarını, SSL sertifikalarını, aaPanel
              tünelini veya PM2 uygulamalarını yönetmek için önce Sunucu Kasası
              üzerinden bir sunucu ekleyin veya seçin.
            </p>
            <Button variant="primary" onClick={() => setActivePage("vault")}>
              <span>06 / Kasa &amp; Zırhlama Sayfasına Git</span>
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
      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-hairline pb-3">
        <div className="min-w-0">
          <div className="font-mono text-[10.5px] uppercase tracking-[0.1em] text-ink-muted">
            {pageEyebrow}
          </div>
          <div className="mt-0.5 flex flex-wrap items-center gap-2.5">
            <h1 className="font-display text-[20px] font-bold tracking-[-0.01em] text-ink">
              {pageTitle}
            </h1>
            {isTermux && <Tag variant="accent">TERMUX</Tag>}
            {overview && (
              <>
                <Tag variant="default">
                  <GlobeIcon size={11} />
                  <span>{getProviderShortLabel(overview.provider)}</span>
                </Tag>
                <Tag variant={getAccessModeVariant(overview.accessMode)}>
                  <Led
                    variant={
                      overview.accessMode === "ssh_readonly" ? "warn" : "ok"
                    }
                  />
                  <span>{formatAccessMode(overview.accessMode)}</span>
                </Tag>
              </>
            )}
          </div>
          {overview && (
            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11px] text-ink-secondary">
              <span>{overview.providerLabel}</span>
              {overview.webServer && <span>Web: {overview.webServer}</span>}
              {overview.dbEngine !== "unknown" && (
                <span>DB: {formatDbEngine(overview.dbEngine)}</span>
              )}
              <span>PM2: {overview.pm2Installed ? "Hazır" : "Yok"}</span>
            </div>
          )}
        </div>

        <Button
          size="sm"
          disabled={loading}
          onClick={() => void refreshActiveServer()}
        >
          <RefreshIcon size={13} className={loading ? "animate-spin" : ""} />
          <span>{loading ? "Taranıyor..." : "Yenile"}</span>
        </Button>
      </div>

      {/* Hata & Bildirim Şeritleri */}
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

      {noticeMsg && !errorMsg && (
        <AlertStrip
          variant="protected"
          right={
            <Button size="sm" onClick={() => setNoticeMsg(null)}>
              Kapat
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
            {activeServer.name} üzerindeki web sunucusu, veritabanı, SSL ve PM2
            envanteri taranıyor...
          </PanelBody>
        </Panel>
      )}

      {/* Provider = none boş durumu */}
      {overview && overview.provider === "none" && (
        <Panel>
          <PanelHeader
            title="WEB YIĞINI TESPİT EDİLMEDİ"
            right={<Tag variant="warn">KURULUM GEREKLİ</Tag>}
          />
          <PanelBody className="flex flex-col items-start gap-4 py-6">
            <div className="flex items-start gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[2px] border border-hard bg-surface text-ink-secondary">
                <GlobeIcon size={18} />
              </div>
              <div className="flex flex-col gap-1">
                <h2 className="font-display text-[14px] font-bold uppercase tracking-[0.04em] text-ink">
                  Nginx, Caddy, MariaDB, PM2 veya aaPanel bulunamadı
                </h2>
                <p className="max-w-[600px] text-[13px] leading-relaxed text-ink-secondary">
                  Bu sunucuda desteklenen bir web sunucusu veya kontrol paneli
                  tespit edilmedi. <span className="font-mono">02 / Paket Kataloğu</span>{" "}
                  üzerinden Nginx, Caddy, MariaDB/PostgreSQL, PM2 veya aaPanel
                  kurulumunu kuyruğa ekleyebilirsiniz.
                </p>
              </div>
            </div>
            <Button variant="primary" onClick={() => setActivePage("catalog")}>
              <span>02 / Paket Kataloğu Sayfasına Git</span>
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

          {/* 4'lü Özet Metrik Şeridi */}
          <div className="grid grid-cols-2 rounded-[2px] border border-hairline bg-card lg:grid-cols-4">
            <div className="flex flex-col gap-1 border-b border-r border-hairline p-3.5 lg:border-b-0">
              <span className="font-mono text-[10px] uppercase tracking-[0.08em] text-ink-muted">
                WEB SİTELERİ
              </span>
              <span className="tabular-mono text-[20px] font-bold text-ink">
                {overview.sites.length}
              </span>
              <span className="font-mono text-[10.5px] text-ink-secondary">
                {overview.sites.filter((s) => s.enabled).length} aktif
              </span>
            </div>

            <div className="flex flex-col gap-1 border-b border-hairline p-3.5 lg:border-r lg:border-b-0">
              <span className="font-mono text-[10px] uppercase tracking-[0.08em] text-ink-muted">
                VERİTABANLARI
              </span>
              <span className="tabular-mono text-[20px] font-bold text-ink">
                {overview.databases.length}
              </span>
              <span className="font-mono text-[10.5px] text-ink-secondary">
                {formatDbEngine(overview.dbEngine)}
              </span>
            </div>

            <div className="flex flex-col gap-1 border-r border-hairline p-3.5">
              <span className="font-mono text-[10px] uppercase tracking-[0.08em] text-ink-muted">
                SSL &amp; FTP
              </span>
              <span className="tabular-mono text-[20px] font-bold text-ink">
                {overview.sslCerts.length}
                {overview.ftpAccounts.length > 0
                  ? ` / ${overview.ftpAccounts.length}`
                  : ""}
              </span>
              <span
                className={`font-mono text-[10.5px] ${
                  expiringSslCount > 0 ? "text-status-warn" : "text-ink-secondary"
                }`}
              >
                {expiringSslCount > 0
                  ? `${expiringSslCount} sertifika <= 14 gün`
                  : "sertifika sağlıklı"}
              </span>
            </div>

            <div className="flex flex-col gap-1 p-3.5">
              <span className="font-mono text-[10px] uppercase tracking-[0.08em] text-ink-muted">
                PM2 UYGULAMALARI
              </span>
              <span className="tabular-mono text-[20px] font-bold text-ink">
                {overview.pm2Apps.length}
              </span>
              <span className="font-mono text-[10.5px] text-ink-secondary">
                {overview.pm2Installed
                  ? `${
                      overview.pm2Apps.filter(
                        (p) => p.status.toLowerCase() === "online"
                      ).length
                    } çevrimiçi`
                  : "PM2 kurulu değil"}
              </span>
            </div>
          </div>

          {/* Sekme Çubuğu */}
          <div
            role="tablist"
            aria-label="Web ve Veritabanı Sekmeleri"
            className="flex flex-wrap gap-1.5 border-b border-hairline pb-2.5"
          >
            {(
              [
                { id: "sites", label: "Siteler", count: overview.sites.length },
                {
                  id: "databases",
                  label: "Veritabanları",
                  count: overview.databases.length,
                },
                {
                  id: "ssl",
                  label:
                    overview.provider === "aapanel" ||
                    overview.ftpAccounts.length > 0
                      ? "SSL & FTP"
                      : "SSL Sertifikaları",
                  count: sslTabCount,
                },
                {
                  id: "apps",
                  label: "PM2 Uygulamaları",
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
                  className={`inline-flex cursor-pointer items-center gap-2 rounded-[2px] border px-3 py-1.5 font-display text-[11.5px] font-bold uppercase tracking-[0.06em] transition-colors ${
                    selected
                      ? "border-hard bg-ink text-card"
                      : "border-hairline bg-card text-ink-secondary hover:border-hard hover:bg-hover hover:text-ink"
                  }`}
                >
                  <span>{tab.label}</span>
                  <span
                    className={`rounded-[2px] px-1.5 py-[1px] font-mono text-[10px] tabular-mono ${
                      selected
                        ? "bg-card text-ink"
                        : "border border-hairline bg-surface text-ink-muted"
                    }`}
                  >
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
            <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-ink-muted">
              TEKNİK NOTLAR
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
