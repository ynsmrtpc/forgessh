import { useState } from "react";
import { useAppStore } from "../store/useAppStore";
import { AlertIcon, AlertStrip, Button, CheckIcon, CopyIcon } from "./ui";
import { tr } from "../lib/tr";

/** Sunucunun kendi konsolunda çalıştırılınca aynı parmak izlerini listeler. */
const VERIFY_COMMAND =
  "for f in /etc/ssh/ssh_host_*_key.pub; do ssh-keygen -lf $f; done";

/** Sunucunun SSH anahtarı değiştiğinde her sayfada görünür; kullanıcı onaylamadan bağlantı kurulmaz. */
export function HostKeyChangePanel() {
  const server = useAppStore((s) =>
    s.servers.find((srv) => srv.id === s.activeServerId)
  );
  const change = useAppStore((s) => s.hostKeyChanges[s.activeServerId]);
  const trustHostKey = useAppStore((s) => s.trustHostKey);
  const refreshInventory = useAppStore((s) => s.refreshInventory);
  const scanning = useAppStore((s) => s.scanningServerId === s.activeServerId);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  if (!server || !change) return null;

  const handleTrust = async () => {
    setSaving(true);
    setError(null);
    try {
      await trustHostKey(server.id, change.observed);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(VERIFY_COMMAND);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Pano kapalıysa komut ekrandan seçilebilir.
    }
  };

  return (
    <AlertStrip variant="conflict" role="alert">
      <div className="flex min-w-0 flex-1 flex-col gap-3 py-1">
        <div className="flex items-start gap-2.5">
          <AlertIcon size={16} className="mt-[2px] shrink-0 text-status-err" />
          <div className="min-w-0">
            <div className="font-display text-[14px] font-bold text-ink">
              {tr("{0} sunucusunun SSH kimliği değişmiş", server.name)}
            </div>
            <p className="mt-0.5 max-w-[760px] text-[12.5px] leading-relaxed text-ink-secondary">
              {tr("Sunucuyu yeniden kurduysanız, SSH anahtarlarını yenilediyseniz ya da bu adres artık başka bir cihaza aitse bu beklenen bir durumdur. Böyle bir değişiklik yapmadıysanız onaylamayın: araya giren biri kayıtlı parolanızı ele geçirebilir.")}
            </p>
          </div>
        </div>

        <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 border-y border-hairline py-2 text-[12px]">
          <dt className="text-ink-muted">{tr("Kayıtlı kimlik")}</dt>
          <dd className="break-all font-mono text-ink-secondary">
            {change.expected}
          </dd>
          <dt className="text-ink-muted">{tr("Şimdi gelen")}</dt>
          <dd className="break-all font-mono font-semibold text-ink">
            {change.observed}
          </dd>
        </dl>

        <div className="flex flex-wrap items-center gap-2 text-[12px] text-ink-secondary">
          <span>
            {tr("Emin olmak için sağlayıcınızın web konsolunda çalıştırın; “Şimdi gelen” değer listede olmalı:")}
          </span>
          <code className="break-all rounded-[2px] bg-hover px-1.5 py-0.5 font-mono text-[11.5px] text-ink">
            {VERIFY_COMMAND}
          </code>
          <Button size="sm" variant="quiet" onClick={() => void handleCopy()}>
            {copied ? <CheckIcon size={12} /> : <CopyIcon size={12} />}
            {copied ? tr("Kopyalandı") : tr("Kopyala")}
          </Button>
        </div>

        {error && <p className="text-[12px] text-status-err">{error}</p>}

        <div className="flex flex-wrap gap-2">
          <Button
            variant="primary"
            disabled={saving}
            onClick={() => void handleTrust()}
          >
            {saving ? tr("Kaydediliyor...") : tr("Yeni Kimliğe Güven ve Bağlan")}
          </Button>
          <Button
            disabled={saving || scanning}
            onClick={() => void refreshInventory(server.id)}
          >
            {scanning ? tr("Deneniyor...") : tr("Tekrar Dene")}
          </Button>
        </div>
      </div>
    </AlertStrip>
  );
}
