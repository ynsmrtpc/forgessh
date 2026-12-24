import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  AlertIcon,
  AlertStrip,
  Button,
  CheckIcon,
  Led,
  LockIcon,
  Panel,
  PanelBody,
  PanelHeader,
  PlusIcon,
  Tag,
} from "../ui";
import {
  ipcWebSiteCreate,
  ipcWebSiteDelete,
  ipcWebSiteGetConfig,
  ipcWebSiteToggle,
} from "../../lib/ipc";
import type {
  WebCapabilities,
  WebProviderKind,
  WebSiteConfigResult,
  WebSiteItem,
  WebSiteType,
} from "../../lib/types";
import {
  extractErrorMessage,
  formatSiteType,
  getSslExpiryTone,
} from "./format";
import { tr } from "../../lib/tr";

export interface SitesTabProps {
  serverId: string;
  provider: WebProviderKind;
  sites: WebSiteItem[];
  capabilities: WebCapabilities;
  onRefresh: () => Promise<void>;
  onNotice: (msg: string) => void;
  onError: (msg: string) => void;
}

export function SitesTab({
  serverId,
  provider,
  sites,
  capabilities,
  onRefresh,
  onNotice,
  onError,
}: SitesTabProps) {
  const isTermux = provider === "termux";
  const [formOpen, setFormOpen] = useState(false);
  const [siteName, setSiteName] = useState("");
  const [domain, setDomain] = useState("");
  const [portInput, setPortInput] = useState(isTermux ? "8081" : "80");
  const [siteType, setSiteType] = useState<WebSiteType>(
    isTermux ? "static" : "php"
  );
  const [rootPath, setRootPath] = useState("");
  const [proxyTarget, setProxyTarget] = useState("http://127.0.0.1:3000");
  const [phpVersion, setPhpVersion] = useState("8.2");
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const [deleteFiles, setDeleteFiles] = useState(false);

  const [configSiteName, setConfigSiteName] = useState<string | null>(null);
  const [configData, setConfigData] = useState<WebSiteConfigResult | null>(null);
  const [configLoading, setConfigLoading] = useState(false);

  const activeServerRef = useRef(serverId);
  const configReqIdRef = useRef(0);

  useEffect(() => {
    activeServerRef.current = serverId;
    configReqIdRef.current += 1;
    setFormOpen(false);
    setBusyKey(null);
    setPendingDeleteId(null);
    setDeleteFiles(false);
    setConfigSiteName(null);
    setConfigData(null);
    setConfigLoading(false);
    setPortInput(isTermux ? "8081" : "80");
    setSiteType(isTermux ? "static" : "php");
  }, [serverId, isTermux]);

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    const targetId = serverId;
    const trimmedName = siteName.trim();
    if (!trimmedName) {
      onError(tr("Site adı zorunludur."));
      return;
    }

    const parsedPort = portInput.trim() ? Number(portInput.trim()) : null;
    if (
      parsedPort !== null &&
      (!Number.isInteger(parsedPort) || parsedPort < 1 || parsedPort > 65535)
    ) {
      onError(tr("Port 1 ile 65535 arasında geçerli bir tam sayı olmalıdır."));
      return;
    }
    if (siteType === "proxy" && !proxyTarget.trim()) {
      onError(tr("Proxy hedef adresi (örn. http://127.0.0.1:3000) zorunludur."));
      return;
    }

    setBusyKey("create");
    try {
      const res = await ipcWebSiteCreate({
        serverId: targetId,
        name: trimmedName,
        domain: !isTermux && domain.trim() ? domain.trim() : null,
        port: parsedPort,
        siteType,
        rootPath: siteType !== "proxy" && rootPath.trim() ? rootPath.trim() : null,
        proxyTarget: siteType === "proxy" ? proxyTarget.trim() : null,
        phpVersion: siteType === "php" && phpVersion.trim() ? phpVersion.trim() : null,
      });
      if (activeServerRef.current !== targetId) return;
      if (!res.ok) {
        onError(res.message || tr("Site oluşturulamadı."));
        return;
      }
      setSiteName("");
      setDomain("");
      setRootPath("");
      setFormOpen(false);
      onNotice(res.message || tr("{0} sitesi oluşturuldu.", trimmedName));
      await onRefresh();
    } catch (err) {
      if (activeServerRef.current !== targetId) return;
      onError(extractErrorMessage(err, tr("Site oluşturma işlemi başarısız oldu.")));
    } finally {
      if (activeServerRef.current === targetId) {
        setBusyKey(null);
      }
    }
  };

  const handleToggle = async (site: WebSiteItem) => {
    const targetId = serverId;
    setBusyKey(`toggle:${site.id}`);
    try {
      const res = await ipcWebSiteToggle(targetId, site.id, !site.enabled);
      if (activeServerRef.current !== targetId) return;
      if (!res.ok) {
        onError(res.message || tr("Site durumu değiştirilemedi."));
        return;
      }
      onNotice(res.message);
      await onRefresh();
    } catch (err) {
      if (activeServerRef.current !== targetId) return;
      onError(extractErrorMessage(err, tr("Site durumu güncellenemedi.")));
    } finally {
      if (activeServerRef.current === targetId) {
        setBusyKey(null);
      }
    }
  };

  const handleDelete = async (site: WebSiteItem) => {
    const targetId = serverId;
    setBusyKey(`delete:${site.id}`);
    try {
      const res = await ipcWebSiteDelete(targetId, site.id, deleteFiles);
      if (activeServerRef.current !== targetId) return;
      if (!res.ok) {
        onError(res.message || tr("Site silinemedi."));
        return;
      }
      setPendingDeleteId(null);
      setDeleteFiles(false);
      if (configSiteName === site.name) {
        setConfigSiteName(null);
        setConfigData(null);
      }
      onNotice(res.message);
      await onRefresh();
    } catch (err) {
      if (activeServerRef.current !== targetId) return;
      onError(extractErrorMessage(err, tr("Site silme işlemi başarısız oldu.")));
    } finally {
      if (activeServerRef.current === targetId) {
        setBusyKey(null);
      }
    }
  };

  const handleReadConfig = async (site: WebSiteItem) => {
    const targetId = serverId;
    const reqId = ++configReqIdRef.current;
    setConfigSiteName(site.name);
    setConfigLoading(true);
    setConfigData(null);
    try {
      const res = await ipcWebSiteGetConfig(targetId, site.id);
      if (
        configReqIdRef.current !== reqId ||
        activeServerRef.current !== targetId
      ) {
        return;
      }
      setConfigData(res);
      if (!res.ok && !res.content.trim()) {
        onError(tr("Site konfigürasyon dosyası okunamadı."));
      }
    } catch (err) {
      if (
        configReqIdRef.current !== reqId ||
        activeServerRef.current !== targetId
      ) {
        return;
      }
      onError(extractErrorMessage(err, tr("Site konfigürasyonu alınamadı.")));
      setConfigSiteName(null);
    } finally {
      if (configReqIdRef.current === reqId) {
        setConfigLoading(false);
      }
    }
  };

  const isReadOnly =
    !capabilities.canCreateSite &&
    !capabilities.canToggleSite &&
    !capabilities.canDeleteSite;

  const inputCls =
    "w-full rounded-[2px] border border-hairline bg-card px-2.5 py-1.5 font-mono text-[12px] text-ink placeholder:text-ink-muted focus:border-hard focus:outline-none";

  return (
    <div className="flex flex-col gap-3">
      {isReadOnly && (
        <AlertStrip variant="warn">
          <LockIcon size={14} className="shrink-0 text-status-warn" />
          <div className="text-[12px] text-ink">
            <span className="font-semibold">{tr("Salt-Okunur Mod:")}</span>{" "}
            <span className="text-ink-secondary">
              {tr("Site oluşturma, açma/kapatma ve silme için yukarıdan aaPanel API anahtarını yerel kasaya kaydedin. Konfigürasyon görüntüleme açıktır.")}
            </span>
          </div>
        </AlertStrip>
      )}

      <Panel>
        <PanelHeader
          title={tr("Web siteleri & reverse proxy")}
          right={
            <div className="flex flex-wrap items-center gap-2">
              {isReadOnly && <Tag variant="warn">{tr("Salt-okunur")}</Tag>}
              <Tag variant="default" className="tabular-mono">
                {tr("{0} site", sites.length)}
              </Tag>
              {capabilities.canCreateSite && (
                <Button
                  size="sm"
                  variant={formOpen ? "hard" : "primary"}
                  onClick={() => setFormOpen((prev) => !prev)}
                >
                  <PlusIcon size={12} />
                  <span>{formOpen ? tr("Formu Kapat") : tr("Yeni Site")}</span>
                </Button>
              )}
            </div>
          }
        />

        {formOpen && capabilities.canCreateSite && (
          <form
            onSubmit={(e) => void handleCreate(e)}
            className="flex flex-col gap-3 border-b border-hairline bg-surface p-3.5"
          >
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-4">
              <div className="flex flex-col gap-1">
                <label
                  htmlFor="ws-site-name"
                  className="font-sans text-[11.5px] text-ink-secondary"
                >
                  {tr("Site Adı")}
                </label>
                <input
                  id="ws-site-name"
                  type="text"
                  value={siteName}
                  onChange={(e) => setSiteName(e.target.value)}
                  placeholder={isTermux ? "ev-panel" : "ornek.alanadi.com"}
                  className={inputCls}
                />
              </div>

              {!isTermux && (
                <div className="flex flex-col gap-1">
                  <label
                    htmlFor="ws-site-domain"
                    className="font-sans text-[11.5px] text-ink-secondary"
                  >
                    {tr("Alan Adı (Domain)")}
                  </label>
                  <input
                    id="ws-site-domain"
                    type="text"
                    value={domain}
                    onChange={(e) => setDomain(e.target.value)}
                    placeholder={tr("app.alanadi.com")}
                    className={inputCls}
                  />
                </div>
              )}

              <div className="flex flex-col gap-1">
                <label
                  htmlFor="ws-site-port"
                  className="font-sans text-[11.5px] text-ink-secondary"
                >
                  {isTermux ? tr("Port (Öneri: 8081+)") : "Port"}
                </label>
                <input
                  id="ws-site-port"
                  type="number"
                  min={1}
                  max={65535}
                  value={portInput}
                  onChange={(e) => setPortInput(e.target.value)}
                  className={`${inputCls} tabular-mono`}
                />
              </div>

              <div className="flex flex-col gap-1">
                <span className="font-sans text-[11.5px] text-ink-secondary">
                  {tr("Site Tipi")}
                </span>
                <div className="grid grid-cols-3 gap-1">
                  {(["php", "static", "proxy"] as const).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setSiteType(t)}
                      aria-pressed={siteType === t}
                      className={`h-[32px] cursor-pointer rounded-[2px] border font-mono text-[10.5px] font-semibold transition-colors ${
                        siteType === t
                          ? "border-accent bg-accent-soft text-accent"
                          : "border-hairline bg-card text-ink-secondary hover:border-hard"
                      }`}
                    >
                      {formatSiteType(t)}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
              {siteType === "proxy" ? (
                <div className="flex flex-col gap-1 lg:col-span-2">
                  <label
                    htmlFor="ws-proxy-target"
                    className="font-sans text-[11.5px] text-ink-secondary"
                  >
                    {tr("Proxy Hedefi")}
                  </label>
                  <input
                    id="ws-proxy-target"
                    type="text"
                    value={proxyTarget}
                    onChange={(e) => setProxyTarget(e.target.value)}
                    placeholder="http://127.0.0.1:3000"
                    className={inputCls}
                  />
                </div>
              ) : (
                <div className="flex flex-col gap-1 lg:col-span-2">
                  <label
                    htmlFor="ws-root-path"
                    className="font-sans text-[11.5px] text-ink-secondary"
                  >
                    {tr("Kök Dizin (opsiyonel)")}
                  </label>
                  <input
                    id="ws-root-path"
                    type="text"
                    value={rootPath}
                    onChange={(e) => setRootPath(e.target.value)}
                    placeholder={
                      isTermux
                        ? "~/sites/proje-adi"
                        : provider === "aapanel"
                          ? "/www/wwwroot/ornek.alanadi.com"
                          : "/var/www/ornek.alanadi.com"
                    }
                    className={inputCls}
                  />
                </div>
              )}

              {siteType === "php" && (
                <div className="flex flex-col gap-1">
                  <label
                    htmlFor="ws-php-version"
                    className="font-sans text-[11.5px] text-ink-secondary"
                  >
                    {tr("PHP Sürümü")}
                  </label>
                  <input
                    id="ws-php-version"
                    type="text"
                    value={phpVersion}
                    onChange={(e) => setPhpVersion(e.target.value)}
                    placeholder="8.2"
                    className={`${inputCls} tabular-mono`}
                  />
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="submit"
                size="sm"
                variant="primary"
                disabled={busyKey !== null}
              >
                {busyKey === "create" ? tr("Oluşturuluyor...") : tr("Siteyi Oluştur")}
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={busyKey !== null}
                onClick={() => setFormOpen(false)}
              >
                {tr("İptal")}
              </Button>
              {isTermux && (
                <span className="font-mono text-[10.5px] text-ink-muted">
                  {tr("Termux rootsuz çalıştığı için 1024 altı (80/443) portlar kullanılamaz.")}
                </span>
              )}
            </div>
          </form>
        )}

        <div className="overflow-x-auto">
          {sites.length === 0 ? (
            <div className="px-4 py-8 text-center font-mono text-[12px] text-ink-muted">
              {tr("Kayıtlı web sitesi bulunmuyor.")}
            </div>
          ) : (
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-hairline font-sans text-[11.5px] text-ink-muted">
                  <th className="px-3.5 py-2 font-semibold">{tr("Durum")}</th>
                  <th className="px-3.5 py-2 font-semibold">{tr("Site / Alan adı")}</th>
                  <th className="px-3.5 py-2 font-semibold">Port</th>
                  <th className="px-3.5 py-2 font-semibold">{tr("Tip")}</th>
                  <th className="px-3.5 py-2 font-semibold">{tr("Hedef / Dizin")}</th>
                  <th className="px-3.5 py-2 font-semibold">SSL</th>
                  <th className="px-3.5 py-2 text-right font-semibold">
                    {tr("Aksiyon")}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline text-[12.5px]">
                {sites.map((site) => {
                  const isDeleting = pendingDeleteId === site.id;
                  const sslTone = getSslExpiryTone(site.sslDaysLeft);
                  return (
                    <tr key={site.id} className="hover:bg-hover">
                      <td className="px-3.5 py-2.5">
                        <span className="inline-flex items-center gap-1.5 font-mono text-[10.5px] font-semibold">
                          <Led variant={site.enabled ? "ok" : "warn"} />
                          <span className={site.enabled ? "text-status-ok" : "text-ink-muted"}>
                            {site.enabled ? tr("Açık") : tr("Pasif")}
                          </span>
                        </span>
                      </td>
                      <td className="px-3.5 py-2.5">
                        <div className="font-mono text-[12px] font-semibold text-ink">
                          {site.domain || site.name}
                        </div>
                        {site.domain && site.domain !== site.name && (
                          <div className="font-mono text-[10.5px] text-ink-muted">
                            {site.name}
                          </div>
                        )}
                      </td>
                      <td className="px-3.5 py-2.5 tabular-mono text-[12px] text-ink-secondary">
                        {site.port ? `:${site.port}` : "—"}
                      </td>
                      <td className="px-3.5 py-2.5">
                        <div className="inline-flex items-center gap-1.5">
                          <Tag variant={site.siteType === "proxy" ? "accent" : "default"}>
                            {formatSiteType(site.siteType)}
                          </Tag>
                          {site.phpVersion && (
                            <span className="tabular-mono text-[10.5px] text-ink-muted">
                              PHP {site.phpVersion}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="max-w-[240px] truncate px-3.5 py-2.5 font-mono text-[11px] text-ink-secondary">
                        {site.siteType === "proxy"
                          ? site.proxyTarget || "—"
                          : site.rootPath || "—"}
                      </td>
                      <td className="px-3.5 py-2.5">
                        {site.sslEnabled ? (
                          <Tag variant={sslTone}>
                            {site.sslDaysLeft !== null &&
                            site.sslDaysLeft !== undefined
                              ? tr("SSL · {0}g", site.sslDaysLeft)
                              : tr("SSL aktif")}
                          </Tag>
                        ) : (
                          <span className="font-mono text-[10.5px] text-ink-muted">
                            HTTP
                          </span>
                        )}
                      </td>
                      <td className="px-3.5 py-2.5">
                        <div className="flex flex-wrap items-center justify-end gap-1.5">
                          {capabilities.canReadSiteConfig && (
                            <Button
                              size="sm"
                              variant={
                                configSiteName === site.name ? "hard" : "default"
                              }
                              onClick={() => void handleReadConfig(site)}
                            >
                              {tr("Konfig")}
                            </Button>
                          )}

                          {capabilities.canToggleSite && (
                            <Button
                              size="sm"
                              variant="quiet"
                              disabled={busyKey !== null}
                              onClick={() => void handleToggle(site)}
                            >
                              {busyKey === `toggle:${site.id}`
                                ? "..."
                                : site.enabled
                                  ? tr("Durdur")
                                  : tr("Aç")}
                            </Button>
                          )}

                          {capabilities.canDeleteSite && !isDeleting && (
                            <Button
                              size="sm"
                              variant="quiet"
                              disabled={busyKey !== null}
                              onClick={() => {
                                setPendingDeleteId(site.id);
                                setDeleteFiles(false);
                              }}
                            >
                              {tr("Sil")}
                            </Button>
                          )}

                          {isDeleting && (
                            <div className="flex flex-wrap items-center justify-end gap-1.5 rounded-[2px] border border-status-err bg-status-err-soft px-2 py-1">
                              <label className="inline-flex cursor-pointer items-center gap-1.5 font-mono text-[10px] text-ink">
                                <input
                                  type="checkbox"
                                  checked={deleteFiles}
                                  onChange={(e) => setDeleteFiles(e.target.checked)}
                                  className="sr-only"
                                />
                                <span
                                  className={`flex h-3 w-3 items-center justify-center rounded-[2px] border ${
                                    deleteFiles
                                      ? "border-status-err bg-status-err text-accent-ink"
                                      : "border-hard bg-card text-transparent"
                                  }`}
                                >
                                  <CheckIcon size={9} />
                                </span>
                                <span>{tr("Dosyaları da sil")}</span>
                              </label>
                              <Button
                                size="sm"
                                variant="primary"
                                disabled={busyKey !== null}
                                onClick={() => void handleDelete(site)}
                              >
                                {busyKey === `delete:${site.id}`
                                  ? tr("Siliniyor...")
                                  : tr("Onayla")}
                              </Button>
                              <Button
                                size="sm"
                                variant="quiet"
                                disabled={busyKey !== null}
                                onClick={() => {
                                  setPendingDeleteId(null);
                                  setDeleteFiles(false);
                                }}
                              >
                                {tr("İptal")}
                              </Button>
                            </div>
                          )}

                          {!capabilities.canReadSiteConfig &&
                            !capabilities.canToggleSite &&
                            !capabilities.canDeleteSite && (
                              <span className="font-mono text-[10.5px] text-ink-muted">
                                {tr("salt-okunur")}
                              </span>
                            )}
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

      {/* Salt-okunur Site Konfigürasyon Çekmecesi */}
      {configSiteName && (
        <Panel>
          <PanelHeader
            title={
              <span className="inline-flex items-center gap-2">
                <span>{tr("Site konfigürasyonu (Salt-okunur)")}</span>
                <Tag variant="accent">{configSiteName}</Tag>
              </span>
            }
            right={
              <Button
                size="sm"
                onClick={() => {
                  setConfigSiteName(null);
                  setConfigData(null);
                }}
              >
                {tr("Kapat")}
              </Button>
            }
          />
          <PanelBody className="p-0">
            <div className="flex items-center justify-between gap-2 border-b border-term-border bg-term-bg px-3.5 py-2 font-mono text-[11px] text-term-muted">
              <span className="truncate">{configData?.path || tr("Okunuyor...")}</span>
              {!configData?.ok && !configLoading && (
                <span className="inline-flex items-center gap-1 text-term-warn">
                  <AlertIcon size={12} />
                  {tr("Kısıtlı")}
                </span>
              )}
            </div>
            <pre className="max-h-80 overflow-auto whitespace-pre-wrap break-words bg-term-bg p-4 font-mono text-[11.5px] leading-[1.55] text-term-ink">
              {configLoading
                ? tr("Konfigürasyon dosyası okunuyor...")
                : configData?.content || tr("İçerik boş.")}
            </pre>
          </PanelBody>
        </Panel>
      )}
    </div>
  );
}
