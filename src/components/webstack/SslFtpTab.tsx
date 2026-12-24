import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  AlertIcon,
  AlertStrip,
  Button,
  CheckIcon,
  LockIcon,
  Panel,
  PanelHeader,
  PlusIcon,
  RefreshIcon,
  ShieldIcon,
  Tag,
} from "../ui";
import {
  ipcWebFtpCreate,
  ipcWebFtpDelete,
  ipcWebSslRenew,
} from "../../lib/ipc";
import type {
  WebCapabilities,
  WebFtpItem,
  WebProviderKind,
  WebSslCertItem,
} from "../../lib/types";
import { extractErrorMessage, getSslExpiryTone } from "./format";
import { tr } from "../../lib/tr";

export interface SslFtpTabProps {
  serverId: string;
  provider: WebProviderKind;
  sslCerts: WebSslCertItem[];
  ftpAccounts: WebFtpItem[];
  capabilities: WebCapabilities;
  onRefresh: () => Promise<void>;
  onNotice: (msg: string) => void;
  onError: (msg: string) => void;
}

export function SslFtpTab({
  serverId,
  provider,
  sslCerts,
  ftpAccounts,
  capabilities,
  onRefresh,
  onNotice,
  onError,
}: SslFtpTabProps) {
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [ftpFormOpen, setFtpFormOpen] = useState(false);
  const [ftpUser, setFtpUser] = useState("");
  const [ftpPass, setFtpPass] = useState("");
  const [ftpPath, setFtpPath] = useState("");
  const [confirmDeleteFtp, setConfirmDeleteFtp] = useState<string | null>(null);
  const [generatedFtpSecret, setGeneratedFtpSecret] = useState<{
    username: string;
    password: string;
  } | null>(null);
  const [copiedFtp, setCopiedFtp] = useState(false);
  const activeServerRef = useRef(serverId);

  useEffect(() => {
    activeServerRef.current = serverId;
    setBusyKey(null);
    setFtpFormOpen(false);
    setConfirmDeleteFtp(null);
    setGeneratedFtpSecret(null);
    setCopiedFtp(false);
  }, [serverId]);

  const showFtpSection = provider === "aapanel" || ftpAccounts.length > 0;
  const expiringCount = sslCerts.filter(
    (c) => c.daysLeft !== null && c.daysLeft !== undefined && c.daysLeft <= 14
  ).length;

  const handleRenewSsl = async (domain: string) => {
    const targetId = serverId;
    setBusyKey(`ssl:${domain}`);
    try {
      const res = await ipcWebSslRenew(targetId, domain);
      if (activeServerRef.current !== targetId) return;
      if (!res.ok) {
        onError(res.message || tr("{0} SSL yenilemesi başarısız.", domain));
        return;
      }
      onNotice(res.message || tr("{0} SSL sertifikası yenilendi.", domain));
      await onRefresh();
    } catch (err) {
      if (activeServerRef.current !== targetId) return;
      onError(extractErrorMessage(err, tr("SSL sertifikası yenilenemedi.")));
    } finally {
      if (activeServerRef.current === targetId) {
        setBusyKey(null);
      }
    }
  };

  const handleFtpCreate = async (e: FormEvent) => {
    e.preventDefault();
    const targetId = serverId;
    const trimmedUser = ftpUser.trim();
    if (!trimmedUser) {
      onError(tr("FTP kullanıcı adı zorunludur."));
      return;
    }
    setBusyKey("ftp:create");
    try {
      const res = await ipcWebFtpCreate(
        targetId,
        trimmedUser,
        ftpPass || null,
        ftpPath.trim() || null
      );
      if (activeServerRef.current !== targetId) return;
      if (!res.ok) {
        onError(res.message || tr("FTP hesabı oluşturulamadı."));
        return;
      }
      if (res.generatedPassword) {
        setGeneratedFtpSecret({
          username: trimmedUser,
          password: res.generatedPassword,
        });
        setCopiedFtp(false);
      }
      setFtpUser("");
      setFtpPass("");
      setFtpPath("");
      setFtpFormOpen(false);
      onNotice(res.message || tr("{0} FTP hesabı oluşturuldu.", trimmedUser));
      await onRefresh();
    } catch (err) {
      if (activeServerRef.current !== targetId) return;
      onError(extractErrorMessage(err, tr("FTP hesabı oluşturma hatası.")));
    } finally {
      if (activeServerRef.current === targetId) {
        setBusyKey(null);
      }
    }
  };

  const handleFtpDelete = async (name: string) => {
    const targetId = serverId;
    setBusyKey(`ftp:delete:${name}`);
    try {
      const res = await ipcWebFtpDelete(targetId, name);
      if (activeServerRef.current !== targetId) return;
      if (!res.ok) {
        onError(res.message || tr("{0} FTP hesabı silinemedi.", name));
        return;
      }
      setConfirmDeleteFtp(null);
      onNotice(res.message || tr("{0} FTP hesabı silindi.", name));
      await onRefresh();
    } catch (err) {
      if (activeServerRef.current !== targetId) return;
      onError(extractErrorMessage(err, tr("FTP hesabı silme hatası.")));
    } finally {
      if (activeServerRef.current === targetId) {
        setBusyKey(null);
      }
    }
  };

  const handleCopyFtpSecret = async () => {
    if (!generatedFtpSecret) return;
    try {
      await navigator.clipboard.writeText(generatedFtpSecret.password);
      setCopiedFtp(true);
    } catch {
      onError(tr("Pano erişimi engellendi; parolayı elle kopyalayın."));
    }
  };

  const inputCls =
    "w-full rounded-[2px] border border-hairline bg-card px-2.5 py-1.5 font-mono text-[12px] text-ink placeholder:text-ink-muted focus:border-hard focus:outline-none";

  return (
    <div className="flex flex-col gap-4">
      {expiringCount > 0 && (
        <AlertStrip variant="warn">
          <AlertIcon size={15} className="shrink-0 text-status-warn" />
          <div className="text-[12px] text-ink">
            <span className="font-semibold">{tr("SSL Süre Uyarısı:")}</span>{" "}
            <span className="tabular-mono font-semibold">{expiringCount}</span>{" "}{tr("sertifikanın bitimine")}{" "}<span className="font-mono">{tr("14 gün")}</span>{" "}{tr("veya daha az kaldı.")}
          </div>
        </AlertStrip>
      )}

      {/* SSL Sertifikaları */}
      <Panel>
        <PanelHeader
          title={
            <span className="inline-flex items-center gap-2">
              <ShieldIcon size={14} className="text-ink-secondary" />
              <span>{tr("SSL / TLS sertifikaları")}</span>
            </span>
          }
          right={
            <div className="flex items-center gap-2">
              {!capabilities.canRenewSsl && sslCerts.length > 0 && (
                <Tag variant="warn">{tr("Yenileme kapalı")}</Tag>
              )}
              <Tag variant="default" className="tabular-mono">
                {tr("{0} sertifika", sslCerts.length)}
              </Tag>
            </div>
          }
        />

        <div className="overflow-x-auto">
          {sslCerts.length === 0 ? (
            <div className="px-4 py-8 text-center font-mono text-[12px] text-ink-muted">
              {provider === "termux"
                ? tr("Termux ortamında yerel SSL sertifikası taranmadı; harici tünel/reverse-proxy önerilir.")
                : tr("Tespit edilen SSL sertifikası bulunmuyor.")}
            </div>
          ) : (
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-hairline font-sans text-[11.5px] text-ink-muted">
                  <th className="px-3.5 py-2 font-semibold">{tr("Alan adı")}</th>
                  <th className="px-3.5 py-2 font-semibold">{tr("Sağlayıcı")}</th>
                  <th className="px-3.5 py-2 font-semibold">{tr("Bitiş tarihi")}</th>
                  <th className="px-3.5 py-2 font-semibold">{tr("Kalan süre")}</th>
                  <th className="px-3.5 py-2 font-semibold">{tr("Dosya yolu")}</th>
                  <th className="px-3.5 py-2 text-right font-semibold">
                    {tr("Aksiyon")}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline text-[12.5px]">
                {sslCerts.map((cert) => {
                  const tone = getSslExpiryTone(cert.daysLeft);
                  const isExpiring =
                    cert.daysLeft !== null &&
                    cert.daysLeft !== undefined &&
                    cert.daysLeft <= 14;
                  const isCritical =
                    cert.daysLeft !== null &&
                    cert.daysLeft !== undefined &&
                    cert.daysLeft <= 7;
                  return (
                    <tr
                      key={cert.certPath}
                      className={
                        isCritical
                          ? "bg-status-err-soft hover:bg-hover"
                          : isExpiring
                            ? "bg-status-warn-soft hover:bg-hover"
                            : "hover:bg-hover"
                      }
                    >
                      <td className="px-3.5 py-2.5 font-mono text-[12px] font-semibold text-ink">
                        {cert.domain}
                      </td>
                      <td className="px-3.5 py-2.5 text-[12px] text-ink-secondary">
                        {cert.issuer || "—"}
                      </td>
                      <td className="px-3.5 py-2.5 tabular-mono text-[12px] text-ink-secondary">
                        {cert.expiresAt || "—"}
                      </td>
                      <td className="px-3.5 py-2.5">
                        <Tag variant={tone}>
                          {cert.daysLeft !== null && cert.daysLeft !== undefined
                            ? cert.daysLeft < 0
                              ? tr("Süresi doldu ({0}g)", cert.daysLeft)
                              : tr("{0} gün", cert.daysLeft)
                            : "—"}
                        </Tag>
                      </td>
                      <td
                        className="max-w-[260px] truncate px-3.5 py-2.5 font-mono text-[11px] text-ink-muted"
                        title={cert.certPath}
                      >
                        {cert.certPath}
                      </td>
                      <td className="px-3.5 py-2.5 text-right">
                        {capabilities.canRenewSsl ? (
                          <Button
                            size="sm"
                            variant={isExpiring ? "primary" : "default"}
                            disabled={busyKey !== null}
                            onClick={() => void handleRenewSsl(cert.domain)}
                          >
                            <RefreshIcon
                              size={12}
                              className={
                                busyKey === `ssl:${cert.domain}`
                                  ? "animate-spin"
                                  : ""
                              }
                            />
                            <span>
                              {busyKey === `ssl:${cert.domain}`
                                ? tr("Yenileniyor...")
                                : tr("Yenile")}
                            </span>
                          </Button>
                        ) : (
                          <span className="font-mono text-[10.5px] text-ink-muted">
                            {tr("salt-okunur")}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </Panel>

      {/* FTP Hesapları (aaPanel veya mevcut hesap varsa) */}
      {showFtpSection && (
        <>
          {generatedFtpSecret && (
            <AlertStrip
              variant="warn"
              right={
                <div className="flex items-center gap-1.5">
                  <Button
                    size="sm"
                    variant="primary"
                    onClick={() => void handleCopyFtpSecret()}
                  >
                    {copiedFtp ? <CheckIcon size={12} /> : null}
                    <span>{copiedFtp ? tr("Kopyalandı") : tr("Kopyala")}</span>
                  </Button>
                  <Button size="sm" onClick={() => setGeneratedFtpSecret(null)}>
                    {tr("Gizle")}
                  </Button>
                </div>
              }
            >
              <LockIcon size={14} className="shrink-0 text-status-warn" />
              <div className="flex flex-wrap items-center gap-2 font-mono text-[11.5px] text-ink">
                <span className="font-semibold">
                  {tr("FTP Parolası ({0}):", generatedFtpSecret.username)}
                </span>
                <code className="select-all rounded-[2px] border border-hard bg-card px-2 py-0.5 font-semibold">
                  {generatedFtpSecret.password}
                </code>
              </div>
            </AlertStrip>
          )}

          <Panel>
            <PanelHeader
              title={tr("FTP hesapları")}
              right={
                <div className="flex items-center gap-2">
                  {!capabilities.canManageFtp && (
                    <Tag variant="warn">{tr("Salt-okunur")}</Tag>
                  )}
                  <Tag variant="default" className="tabular-mono">
                    {tr("{0} hesap", ftpAccounts.length)}
                  </Tag>
                  {capabilities.canManageFtp && (
                    <Button
                      size="sm"
                      variant={ftpFormOpen ? "hard" : "primary"}
                      onClick={() => setFtpFormOpen((prev) => !prev)}
                    >
                      <PlusIcon size={12} />
                      <span>{ftpFormOpen ? tr("Formu Kapat") : tr("Yeni FTP")}</span>
                    </Button>
                  )}
                </div>
              }
            />

            {ftpFormOpen && capabilities.canManageFtp && (
              <form
                onSubmit={(e) => void handleFtpCreate(e)}
                className="flex flex-col gap-3 border-b border-hairline bg-surface p-3.5"
              >
                <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                  <div className="flex flex-col gap-1">
                    <label
                      htmlFor="ws-ftp-user"
                      className="font-sans text-[11.5px] text-ink-secondary"
                    >
                      {tr("FTP Kullanıcı Adı")}
                    </label>
                    <input
                      id="ws-ftp-user"
                      type="text"
                      value={ftpUser}
                      onChange={(e) => setFtpUser(e.target.value)}
                      placeholder="site_ftp"
                      className={inputCls}
                    />
                  </div>
                  <div className="flex flex-col gap-1">
                    <label
                      htmlFor="ws-ftp-pass"
                      className="font-sans text-[11.5px] text-ink-secondary"
                    >
                      {tr("Parola (opsiyonel)")}
                    </label>
                    <input
                      id="ws-ftp-pass"
                      type="password"
                      value={ftpPass}
                      onChange={(e) => setFtpPass(e.target.value)}
                      placeholder={tr("Boş bırakılırsa otomatik üretilir")}
                      className={inputCls}
                    />
                  </div>
                  <div className="flex flex-col gap-1">
                    <label
                      htmlFor="ws-ftp-path"
                      className="font-sans text-[11.5px] text-ink-secondary"
                    >
                      {tr("Kök Dizin (opsiyonel)")}
                    </label>
                    <input
                      id="ws-ftp-path"
                      type="text"
                      value={ftpPath}
                      onChange={(e) => setFtpPath(e.target.value)}
                      placeholder="/www/wwwroot/site"
                      className={inputCls}
                    />
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    type="submit"
                    size="sm"
                    variant="primary"
                    disabled={busyKey !== null}
                  >
                    {busyKey === "ftp:create" ? tr("Oluşturuluyor...") : tr("FTP Hesabı Oluştur")}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    disabled={busyKey !== null}
                    onClick={() => setFtpFormOpen(false)}
                  >
                    {tr("İptal")}
                  </Button>
                </div>
              </form>
            )}

            <div className="overflow-x-auto">
              {ftpAccounts.length === 0 ? (
                <div className="px-4 py-6 text-center font-mono text-[12px] text-ink-muted">
                  {tr("Kayıtlı FTP hesabı bulunmuyor.")}
                </div>
              ) : (
                <table className="w-full border-collapse text-left">
                  <thead>
                    <tr className="border-b border-hairline font-sans text-[11.5px] text-ink-muted">
                      <th className="px-3.5 py-2 font-semibold">{tr("Kullanıcı")}</th>
                      <th className="px-3.5 py-2 font-semibold">{tr("Kök dizin")}</th>
                      <th className="px-3.5 py-2 font-semibold">{tr("Durum")}</th>
                      <th className="px-3.5 py-2 text-right font-semibold">
                        {tr("Aksiyon")}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-hairline text-[12.5px]">
                    {ftpAccounts.map((ftp) => {
                      const isConfirming = confirmDeleteFtp === ftp.name;
                      const isActive =
                        ftp.status.toLowerCase() === "active" ||
                        ftp.status.toLowerCase() === "1" ||
                        ftp.status.toLowerCase() === "enabled";
                      return (
                        <tr key={ftp.name} className="hover:bg-hover">
                          <td className="px-3.5 py-2.5 font-mono text-[12px] font-semibold text-ink">
                            {ftp.name}
                          </td>
                          <td className="px-3.5 py-2.5 font-mono text-[11.5px] text-ink-secondary">
                            {ftp.path || "—"}
                          </td>
                          <td className="px-3.5 py-2.5">
                            <Tag variant={isActive ? "ok" : "default"}>
                              {isActive ? tr("Aktif") : ftp.status.toUpperCase()}
                            </Tag>
                          </td>
                          <td className="px-3.5 py-2.5 text-right">
                            {capabilities.canManageFtp && !isConfirming && (
                              <Button
                                size="sm"
                                disabled={busyKey !== null}
                                onClick={() => setConfirmDeleteFtp(ftp.name)}
                              >
                                {tr("Sil")}
                              </Button>
                            )}
                            {capabilities.canManageFtp && isConfirming && (
                              <div className="inline-flex items-center gap-1.5 rounded-[2px] border border-status-err bg-status-err-soft px-2 py-1">
                                <Button
                                  size="sm"
                                  variant="primary"
                                  disabled={busyKey !== null}
                                  onClick={() => void handleFtpDelete(ftp.name)}
                                >
                                  {tr("Onayla")}
                                </Button>
                                <Button
                                  size="sm"
                                  disabled={busyKey !== null}
                                  onClick={() => setConfirmDeleteFtp(null)}
                                >
                                  {tr("İptal")}
                                </Button>
                              </div>
                            )}
                            {!capabilities.canManageFtp && (
                              <span className="font-mono text-[10.5px] text-ink-muted">
                                {tr("salt-okunur")}
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>
          </Panel>
        </>
      )}
    </div>
  );
}
