import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  AlertIcon,
  AlertStrip,
  ArrowRightIcon,
  Button,
  CheckIcon,
  Led,
  LockIcon,
  Panel,
  PanelBody,
  PanelHeader,
  ShieldIcon,
  Tag,
} from "../ui";
import {
  ipcWebClearAaPanelConfig,
  ipcWebSaveAaPanelConfig,
} from "../../lib/ipc";
import type { AaPanelInfo } from "../../lib/types";
import { extractErrorMessage } from "./format";

export interface AaPanelConfigPanelProps {
  serverId: string;
  info: AaPanelInfo;
  onUpdated: (next: AaPanelInfo, notice: string) => void;
  onOpenFiles: () => void;
}

export function AaPanelConfigPanel({
  serverId,
  info,
  onUpdated,
  onOpenFiles,
}: AaPanelConfigPanelProps) {
  const [expanded, setExpanded] = useState(!info.apiKeyConfigured);
  const [apiKey, setApiKey] = useState("");
  const [portInput, setPortInput] = useState(
    info.port ? String(info.port) : "7800"
  );
  const [useTls, setUseTls] = useState(info.useTls);
  const [busy, setBusy] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const activeServerRef = useRef(serverId);

  useEffect(() => {
    activeServerRef.current = serverId;
    setApiKey("");
    setPortInput(info.port ? String(info.port) : "7800");
    setUseTls(info.useTls);
    setBusy(false);
    setConfirmClear(false);
    setErrorMsg(null);
  }, [serverId, info.port, info.useTls]);

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    const targetId = serverId;
    setErrorMsg(null);

    const trimmedKey = apiKey.trim();
    if (!trimmedKey) {
      setErrorMsg("aaPanel API anahtarı (api_sk) boş bırakılamaz.");
      return;
    }

    const parsedPort = portInput.trim() ? Number(portInput.trim()) : null;
    if (
      parsedPort !== null &&
      (!Number.isInteger(parsedPort) || parsedPort < 1 || parsedPort > 65535)
    ) {
      setErrorMsg("Panel portu 1 ile 65535 arasında geçerli bir tam sayı olmalıdır.");
      return;
    }

    setBusy(true);
    try {
      const updated = await ipcWebSaveAaPanelConfig({
        serverId: targetId,
        apiKey: trimmedKey,
        port: parsedPort,
        useTls,
      });
      if (activeServerRef.current !== targetId) return;
      setApiKey("");
      setExpanded(false);
      onUpdated(
        updated,
        "aaPanel API anahtarı yerel kasaya şifrelenerek kaydedildi; SSH tünel modu etkin."
      );
    } catch (err) {
      if (activeServerRef.current !== targetId) return;
      setErrorMsg(
        extractErrorMessage(err, "aaPanel yapılandırması kaydedilemedi.")
      );
    } finally {
      if (activeServerRef.current === targetId) {
        setBusy(false);
      }
    }
  };

  const handleClear = async () => {
    const targetId = serverId;
    setErrorMsg(null);
    setBusy(true);
    try {
      const updated = await ipcWebClearAaPanelConfig(targetId);
      if (activeServerRef.current !== targetId) return;
      setApiKey("");
      setConfirmClear(false);
      onUpdated(
        updated,
        "aaPanel API anahtarı yerel kasadan silindi; salt-okunur SSH moduna dönüldü."
      );
    } catch (err) {
      if (activeServerRef.current !== targetId) return;
      setErrorMsg(
        extractErrorMessage(err, "aaPanel API anahtarı silinemedi.")
      );
    } finally {
      if (activeServerRef.current === targetId) {
        setBusy(false);
      }
    }
  };

  const panelRunning = (info.panelStatus ?? "").toLowerCase().includes("run");

  return (
    <Panel className="border-hard">
      <PanelHeader
        title={
          <span className="inline-flex items-center gap-2">
            <ShieldIcon size={14} className="text-accent" />
            <span>AAPANEL TÜNEL &amp; OPEN API DURUMU</span>
          </span>
        }
        right={
          <div className="flex flex-wrap items-center gap-1.5">
            <Tag variant={info.apiKeyConfigured ? "ok" : "warn"}>
              <Led variant={info.apiKeyConfigured ? "ok" : "warn"} />
              <span>
                {info.apiKeyConfigured
                  ? "API: KASADA KAYITLI"
                  : "API ANAHTARI YOK"}
              </span>
            </Tag>
            <Button
              size="sm"
              variant={expanded ? "hard" : "default"}
              onClick={() => setExpanded((prev) => !prev)}
            >
              {expanded ? "Formu Gizle" : "API Ayarla"}
            </Button>
          </div>
        }
      />

      <PanelBody className="flex flex-col gap-3">
        {/* Teknik durum satırı */}
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
          <div className="rounded-[2px] border border-hairline bg-surface px-2.5 py-2">
            <div className="font-mono text-[9.5px] uppercase tracking-[0.07em] text-ink-muted">
              PORT (port.pl)
            </div>
            <div className="mt-0.5 tabular-mono text-[13px] font-bold text-ink">
              {info.port ? `:${info.port}` : "—"}
            </div>
          </div>

          <div className="rounded-[2px] border border-hairline bg-surface px-2.5 py-2">
            <div className="font-mono text-[9.5px] uppercase tracking-[0.07em] text-ink-muted">
              PROTOKOL / TLS
            </div>
            <div className="mt-0.5 font-mono text-[12px] font-bold text-ink">
              {info.useTls ? "HTTPS (TLS)" : "HTTP"}
            </div>
          </div>

          <div className="rounded-[2px] border border-hairline bg-surface px-2.5 py-2">
            <div className="font-mono text-[9.5px] uppercase tracking-[0.07em] text-ink-muted">
              SÜRÜM
            </div>
            <div className="mt-0.5 tabular-mono text-[12px] font-bold text-ink">
              {info.version || "—"}
            </div>
          </div>

          <div className="rounded-[2px] border border-hairline bg-surface px-2.5 py-2">
            <div className="font-mono text-[9.5px] uppercase tracking-[0.07em] text-ink-muted">
              BT DURUMU
            </div>
            <div className="mt-0.5 inline-flex items-center gap-1.5 font-mono text-[11.5px] font-bold text-ink">
              <Led variant={panelRunning ? "ok" : "warn"} />
              <span>{info.panelStatus ? info.panelStatus.toUpperCase() : "BİLİNMİYOR"}</span>
            </div>
          </div>

          <div className="rounded-[2px] border border-hairline bg-surface px-2.5 py-2">
            <div className="font-mono text-[9.5px] uppercase tracking-[0.07em] text-ink-muted">
              API DURUMU
            </div>
            <div className="mt-0.5 font-mono text-[11.5px] font-bold text-ink">
              {info.apiEnabled ? "AÇIK" : "KAPALI"}
            </div>
          </div>

          <div className="rounded-[2px] border border-hairline bg-surface px-2.5 py-2">
            <div className="font-mono text-[9.5px] uppercase tracking-[0.07em] text-ink-muted">
              TÜNEL / GİRİŞ YOLU
            </div>
            <div className="mt-0.5 font-mono text-[11.5px] font-bold text-ink">
              {info.tunnelReady ? "TÜNEL HAZIR" : "KAPALI"}
              {info.hasEntrancePath ? " · ÖZEL" : ""}
            </div>
          </div>
        </div>

        {/* Güvenlik ve CVE uyarı notları */}
        <div className="grid grid-cols-1 gap-2 lg:grid-cols-2">
          <AlertStrip variant="protected">
            <LockIcon size={14} className="shrink-0 text-status-ok" />
            <div className="text-[11.5px] leading-snug text-ink">
              <span className="font-semibold">direct-tcpip SSH Tüneli:</span>{" "}
              <span className="text-ink-secondary">
                aaPanel portu dış ağa açılmaz; istekler yalnızca{" "}
                <span className="font-mono">127.0.0.1</span> üzerinden geçici
                loopback tünel ile imzalanarak iletilir.
              </span>
            </div>
          </AlertStrip>

          <AlertStrip
            variant="warn"
            right={
              <Button size="sm" onClick={onOpenFiles}>
                <span>Dosyalar</span>
                <ArrowRightIcon size={12} />
              </Button>
            }
          >
            <AlertIcon size={14} className="shrink-0 text-status-warn" />
            <div className="text-[11.5px] leading-snug text-ink">
              <span className="font-semibold">CVE Güvenlik Kuralı:</span>{" "}
              <span className="text-ink-secondary">
                Dosya düzenleme için aaPanel dosya yöneticisi kullanılmaz;
                ForgeSSH <span className="font-semibold">Dosya &amp; Konfigürasyon</span>{" "}
                modülünü kullanın.
              </span>
            </div>
          </AlertStrip>
        </div>

        {info.warning && (
          <div className="rounded-[2px] border border-status-warn bg-status-warn-soft px-3 py-2 font-mono text-[11.5px] text-ink">
            {info.warning}
          </div>
        )}

        {/* Genişletilebilir API Anahtarı Formu */}
        {expanded && (
          <form
            onSubmit={(e) => void handleSave(e)}
            className="flex flex-col gap-3 rounded-[2px] border border-hairline bg-surface p-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-hairline pb-2">
              <span className="font-display text-[11px] font-bold uppercase tracking-[0.08em] text-ink">
                Yerel Kasa · aaPanel Open API Kimlik Bilgisi
              </span>
              <span className="font-mono text-[10.5px] text-ink-muted">
                Anahtar kaydedildikten sonra bir daha ekranda gösterilmez
              </span>
            </div>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
              <div className="flex flex-col gap-1 md:col-span-6">
                <label
                  htmlFor="aapanel-api-key"
                  className="font-mono text-[10px] uppercase tracking-[0.06em] text-ink-secondary"
                >
                  API Anahtarı (api_sk)
                </label>
                <input
                  id="aapanel-api-key"
                  type="password"
                  autoComplete="off"
                  value={apiKey}
                  onChange={(e) => setApiKey(e.target.value)}
                  placeholder={
                    info.apiKeyConfigured
                      ? "Kasada kayıtlı anahtarı yenilemek için girin"
                      : "aaPanel → Settings → API üzerinden aldığınız anahtar"
                  }
                  className="w-full rounded-[2px] border border-hairline bg-card px-2.5 py-1.5 font-mono text-[12px] text-ink placeholder:text-ink-muted focus:border-hard focus:outline-none"
                />
              </div>

              <div className="flex flex-col gap-1 md:col-span-3">
                <label
                  htmlFor="aapanel-port"
                  className="font-mono text-[10px] uppercase tracking-[0.06em] text-ink-secondary"
                >
                  Panel Portu
                </label>
                <input
                  id="aapanel-port"
                  type="number"
                  min={1}
                  max={65535}
                  value={portInput}
                  onChange={(e) => setPortInput(e.target.value)}
                  className="w-full rounded-[2px] border border-hairline bg-card px-2.5 py-1.5 tabular-mono text-[12px] text-ink focus:border-hard focus:outline-none"
                />
              </div>

              <div className="flex flex-col gap-1 md:col-span-3">
                <span className="font-mono text-[10px] uppercase tracking-[0.06em] text-ink-secondary">
                  Panel TLS
                </span>
                <button
                  type="button"
                  onClick={() => setUseTls((prev) => !prev)}
                  aria-pressed={useTls}
                  className={`flex h-[32px] cursor-pointer items-center justify-between rounded-[2px] border px-2.5 font-mono text-[11px] font-semibold transition-colors ${
                    useTls
                      ? "border-hard bg-hover text-ink"
                      : "border-hairline bg-card text-ink-secondary hover:border-hard"
                  }`}
                >
                  <span>{useTls ? "HTTPS (TLS)" : "HTTP"}</span>
                  <span
                    className={`flex h-3.5 w-3.5 items-center justify-center rounded-[2px] border ${
                      useTls
                        ? "border-accent bg-accent text-accent-ink"
                        : "border-hard bg-card text-transparent"
                    }`}
                  >
                    <CheckIcon size={10} />
                  </span>
                </button>
              </div>
            </div>

            {errorMsg && (
              <div className="rounded-[2px] border border-status-err bg-status-err-soft px-2.5 py-1.5 font-mono text-[11.5px] text-status-err">
                {errorMsg}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
              <div className="flex flex-wrap items-center gap-2">
                <Button type="submit" variant="primary" size="sm" disabled={busy}>
                  <LockIcon size={12} />
                  <span>{busy ? "Kaydediliyor..." : "Kasaya Kaydet"}</span>
                </Button>

                {info.apiKeyConfigured && !confirmClear && (
                  <Button
                    type="button"
                    size="sm"
                    disabled={busy}
                    onClick={() => setConfirmClear(true)}
                  >
                    Anahtarı Temizle
                  </Button>
                )}

                {info.apiKeyConfigured && confirmClear && (
                  <>
                    <Button
                      type="button"
                      size="sm"
                      variant="hard"
                      disabled={busy}
                      onClick={() => void handleClear()}
                    >
                      Silmeyi Onayla
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      disabled={busy}
                      onClick={() => setConfirmClear(false)}
                    >
                      Vazgeç
                    </Button>
                  </>
                )}
              </div>

              <span className="font-mono text-[10.5px] text-ink-muted">
                aaPanel beyaz liste notu: Sunucu yerel loopback (127.0.0.1) izinli olmalıdır
              </span>
            </div>
          </form>
        )}
      </PanelBody>
    </Panel>
  );
}
