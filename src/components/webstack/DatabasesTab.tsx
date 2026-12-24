import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  AlertStrip,
  Button,
  CheckIcon,
  DatabaseIcon,
  LockIcon,
  Panel,
  PanelHeader,
  PlusIcon,
  Tag,
} from "../ui";
import {
  ipcWebDbBackup,
  ipcWebDbCreate,
  ipcWebDbDelete,
} from "../../lib/ipc";
import type {
  DbEngine,
  WebCapabilities,
  WebDatabaseItem,
} from "../../lib/types";
import { extractErrorMessage, formatBytesCompact, formatDbEngine } from "./format";
import { tr } from "../../lib/tr";

export interface DatabasesTabProps {
  serverId: string;
  dbEngine: DbEngine;
  databases: WebDatabaseItem[];
  capabilities: WebCapabilities;
  onRefresh: () => Promise<void>;
  onNotice: (msg: string) => void;
  onError: (msg: string) => void;
}

export function DatabasesTab({
  serverId,
  dbEngine,
  databases,
  capabilities,
  onRefresh,
  onNotice,
  onError,
}: DatabasesTabProps) {
  const [formOpen, setFormOpen] = useState(false);
  const [dbName, setDbName] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const [generatedSecret, setGeneratedSecret] = useState<{
    dbName: string;
    username: string;
    password: string;
  } | null>(null);
  const [copiedSecret, setCopiedSecret] = useState(false);
  const [lastBackupPath, setLastBackupPath] = useState<string | null>(null);
  const [confirmDeleteName, setConfirmDeleteName] = useState<string | null>(null);
  const activeServerRef = useRef(serverId);

  useEffect(() => {
    activeServerRef.current = serverId;
    setFormOpen(false);
    setBusyKey(null);
    setGeneratedSecret(null);
    setCopiedSecret(false);
    setLastBackupPath(null);
    setConfirmDeleteName(null);
  }, [serverId]);

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    const targetId = serverId;
    const trimmedName = dbName.trim();
    if (!trimmedName) {
      onError(tr("Veritabanı adı zorunludur."));
      return;
    }
    setBusyKey("create");
    try {
      const res = await ipcWebDbCreate({
        serverId: targetId,
        name: trimmedName,
        username: username.trim() || null,
        password: password || null,
      });
      if (activeServerRef.current !== targetId) return;
      if (!res.ok) {
        onError(res.message || tr("Veritabanı oluşturulamadı."));
        return;
      }
      if (res.generatedPassword) {
        setGeneratedSecret({
          dbName: trimmedName,
          username: username.trim() || trimmedName,
          password: res.generatedPassword,
        });
        setCopiedSecret(false);
      }
      setDbName("");
      setUsername("");
      setPassword("");
      setFormOpen(false);
      onNotice(res.message || tr("{0} veritabanı oluşturuldu.", trimmedName));
      await onRefresh();
    } catch (err) {
      if (activeServerRef.current !== targetId) return;
      onError(extractErrorMessage(err, tr("Veritabanı oluşturma hatası.")));
    } finally {
      if (activeServerRef.current === targetId) {
        setBusyKey(null);
      }
    }
  };

  const handleBackup = async (db: WebDatabaseItem) => {
    const targetId = serverId;
    setBusyKey(`backup:${db.name}`);
    try {
      const res = await ipcWebDbBackup(targetId, db.name);
      if (activeServerRef.current !== targetId) return;
      if (!res.ok) {
        onError(res.message || `${db.name} yedeklenemedi.`);
        return;
      }
      if (res.backupPath) {
        setLastBackupPath(res.backupPath);
      }
      onNotice(
        res.backupPath
          ? `${db.name} yedeklendi: ${res.backupPath}`
          : res.message || tr("{0} yedeği alındı.", db.name)
      );
    } catch (err) {
      if (activeServerRef.current !== targetId) return;
      onError(extractErrorMessage(err, tr("Veritabanı yedekleme hatası.")));
    } finally {
      if (activeServerRef.current === targetId) {
        setBusyKey(null);
      }
    }
  };

  const handleDelete = async (db: WebDatabaseItem) => {
    const targetId = serverId;
    setBusyKey(`delete:${db.name}`);
    try {
      const res = await ipcWebDbDelete(targetId, db.name, db.username);
      if (activeServerRef.current !== targetId) return;
      if (!res.ok) {
        onError(res.message || `${db.name} silinemedi.`);
        return;
      }
      setConfirmDeleteName(null);
      onNotice(res.message || tr("{0} veritabanı silindi.", db.name));
      await onRefresh();
    } catch (err) {
      if (activeServerRef.current !== targetId) return;
      onError(extractErrorMessage(err, tr("Veritabanı silme hatası.")));
    } finally {
      if (activeServerRef.current === targetId) {
        setBusyKey(null);
      }
    }
  };

  const handleCopySecret = async () => {
    if (!generatedSecret) return;
    try {
      await navigator.clipboard.writeText(generatedSecret.password);
      setCopiedSecret(true);
    } catch {
      onError(tr("Pano erişimi engellendi; parolayı elle kopyalayın."));
    }
  };

  const isReadOnly =
    !capabilities.canCreateDb &&
    !capabilities.canBackupDb &&
    !capabilities.canDeleteDb;

  const inputCls =
    "w-full rounded-[2px] border border-hairline bg-card px-2.5 py-1.5 font-mono text-[12px] text-ink placeholder:text-ink-muted focus:border-hard focus:outline-none";

  return (
    <div className="flex flex-col gap-3">
      {generatedSecret && (
        <AlertStrip
          variant="warn"
          right={
            <div className="flex items-center gap-1.5">
              <Button size="sm" variant="primary" onClick={() => void handleCopySecret()}>
                {copiedSecret ? <CheckIcon size={12} /> : null}
                <span>{copiedSecret ? tr("Kopyalandı") : tr("Kopyala")}</span>
              </Button>
              <Button size="sm" onClick={() => setGeneratedSecret(null)}>
                {tr("Gizle")}
              </Button>
            </div>
          }
        >
          <LockIcon size={14} className="shrink-0 text-status-warn" />
          <div className="flex min-w-0 flex-col gap-1 text-[12px] text-ink">
            <span className="font-semibold">
              {tr("Oluşturulan Parola (Yalnızca Bir Kez Gösterilir):")}
            </span>
            <div className="flex flex-wrap items-center gap-2 font-mono text-[11.5px]">
              <span className="text-ink-secondary">
                {generatedSecret.dbName} / {generatedSecret.username}:
              </span>
              <code className="select-all rounded-[2px] border border-hard bg-card px-2 py-0.5 font-semibold text-ink">
                {generatedSecret.password}
              </code>
            </div>
          </div>
        </AlertStrip>
      )}

      {lastBackupPath && (
        <AlertStrip
          variant="protected"
          right={
            <Button size="sm" onClick={() => setLastBackupPath(null)}>
              {tr("Kapat")}
            </Button>
          }
        >
          <DatabaseIcon size={14} className="shrink-0 text-status-ok" />
          <div className="min-w-0 font-mono text-[11.5px] text-ink">
            <span className="font-semibold">{tr("Son Yedek (.sql.gz):")}</span>{" "}
            <span className="select-all break-all text-ink-secondary">
              {lastBackupPath}
            </span>
          </div>
        </AlertStrip>
      )}

      {isReadOnly && (
        <AlertStrip variant="warn">
          <LockIcon size={14} className="shrink-0 text-status-warn" />
          <div className="text-[12px] text-ink">
            <span className="font-semibold">{tr("Salt-Okunur Mod:")}</span>{" "}
            <span className="text-ink-secondary">
              {tr("Veritabanı oluşturma, yedekleme ve silme için aaPanel API anahtarını yerel kasaya ekleyin.")}
            </span>
          </div>
        </AlertStrip>
      )}

      <Panel>
        <PanelHeader
          title={
            <span className="inline-flex items-center gap-2">
              <DatabaseIcon size={14} className="text-ink-secondary" />
              <span>{tr("Veritabanları")}</span>
            </span>
          }
          right={
            <div className="flex flex-wrap items-center gap-2">
              <Tag variant="default">{formatDbEngine(dbEngine).toUpperCase()}</Tag>
              {isReadOnly && <Tag variant="warn">{tr("Salt-okunur")}</Tag>}
              <Tag variant="default" className="tabular-mono">
                {tr("{0} DB", databases.length)}
              </Tag>
              {capabilities.canCreateDb && (
                <Button
                  size="sm"
                  variant={formOpen ? "hard" : "primary"}
                  onClick={() => setFormOpen((prev) => !prev)}
                >
                  <PlusIcon size={12} />
                  <span>{formOpen ? tr("Formu Kapat") : tr("Yeni Veritabanı")}</span>
                </Button>
              )}
            </div>
          }
        />

        {formOpen && capabilities.canCreateDb && (
          <form
            onSubmit={(e) => void handleCreate(e)}
            className="flex flex-col gap-3 border-b border-hairline bg-surface p-3.5"
          >
            <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
              <div className="flex flex-col gap-1">
                <label
                  htmlFor="ws-db-name"
                  className="font-sans text-[11.5px] text-ink-secondary"
                >
                  {tr("Veritabanı Adı")}
                </label>
                <input
                  id="ws-db-name"
                  type="text"
                  value={dbName}
                  onChange={(e) => setDbName(e.target.value)}
                  placeholder={tr("proje_db")}
                  className={inputCls}
                />
              </div>

              <div className="flex flex-col gap-1">
                <label
                  htmlFor="ws-db-user"
                  className="font-sans text-[11.5px] text-ink-secondary"
                >
                  {tr("Kullanıcı (opsiyonel)")}
                </label>
                <input
                  id="ws-db-user"
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder={tr("Boş bırakılırsa otomatik üretilir")}
                  className={inputCls}
                />
              </div>

              <div className="flex flex-col gap-1">
                <label
                  htmlFor="ws-db-pass"
                  className="font-sans text-[11.5px] text-ink-secondary"
                >
                  {tr("Parola (opsiyonel)")}
                </label>
                <input
                  id="ws-db-pass"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={tr("Boş bırakılırsa güçlü parola üretilir")}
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
                {busyKey === "create"
                  ? tr("Oluşturuluyor...")
                  : tr("Veritabanı Oluştur")}
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={busyKey !== null}
                onClick={() => setFormOpen(false)}
              >
                {tr("İptal")}
              </Button>
            </div>
          </form>
        )}

        <div className="overflow-x-auto">
          {databases.length === 0 ? (
            <div className="px-4 py-8 text-center font-mono text-[12px] text-ink-muted">
              {tr("Tespit edilen veritabanı bulunmuyor.")}
            </div>
          ) : (
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-hairline font-sans text-[11.5px] text-ink-muted">
                  <th className="px-3.5 py-2 font-semibold">{tr("Veritabanı")}</th>
                  <th className="px-3.5 py-2 font-semibold">{tr("Motor")}</th>
                  <th className="px-3.5 py-2 font-semibold">{tr("Kullanıcı / Host")}</th>
                  <th className="px-3.5 py-2 font-semibold">{tr("Boyut")}</th>
                  <th className="px-3.5 py-2 font-semibold">{tr("Tablo")}</th>
                  <th className="px-3.5 py-2 text-right font-semibold">
                    {tr("Aksiyon")}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline text-[12.5px]">
                {databases.map((db) => {
                  const isConfirming = confirmDeleteName === db.name;
                  return (
                    <tr key={`${db.engine}-${db.name}`} className="hover:bg-hover">
                      <td className="px-3.5 py-2.5 font-mono text-[12px] font-semibold text-ink">
                        {db.name}
                      </td>
                      <td className="px-3.5 py-2.5">
                        <Tag variant="default">{formatDbEngine(db.engine)}</Tag>
                      </td>
                      <td className="px-3.5 py-2.5 font-mono text-[11.5px] text-ink-secondary">
                        {db.username || "—"}
                        {db.host ? `@${db.host}` : ""}
                      </td>
                      <td className="px-3.5 py-2.5 tabular-mono text-[12px] text-ink-secondary">
                        {formatBytesCompact(db.sizeBytes)}
                      </td>
                      <td className="px-3.5 py-2.5 tabular-mono text-[12px] text-ink-secondary">
                        {db.tableCount !== null && db.tableCount !== undefined
                          ? db.tableCount
                          : "—"}
                      </td>
                      <td className="px-3.5 py-2.5">
                        <div className="flex flex-wrap items-center justify-end gap-1.5">
                          {capabilities.canBackupDb && (
                            <Button
                              size="sm"
                              variant="quiet"
                              disabled={busyKey !== null}
                              onClick={() => void handleBackup(db)}
                            >
                              {busyKey === `backup:${db.name}`
                                ? tr("Yedekleniyor...")
                                : tr("Yedekle (.sql.gz)")}
                            </Button>
                          )}

                          {capabilities.canDeleteDb && !isConfirming && (
                            <Button
                              size="sm"
                              variant="quiet"
                              disabled={busyKey !== null}
                              onClick={() => setConfirmDeleteName(db.name)}
                            >
                              {tr("Sil")}
                            </Button>
                          )}

                          {isConfirming && (
                            <div className="inline-flex items-center gap-1.5 rounded-[2px] border border-status-err bg-status-err-soft px-2 py-1">
                              <span className="font-mono text-[10px] font-semibold text-status-err">
                                {tr("Emin misiniz?")}
                              </span>
                              <Button
                                size="sm"
                                variant="primary"
                                disabled={busyKey !== null}
                                onClick={() => void handleDelete(db)}
                              >
                                {busyKey === `delete:${db.name}`
                                  ? tr("Siliniyor...")
                                  : tr("Kalıcı Sil")}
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

                          {isReadOnly && (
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
    </div>
  );
}
