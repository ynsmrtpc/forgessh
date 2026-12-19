import { useState } from "react";
import {
  AlertStrip,
  Button,
  CheckIcon,
  Led,
  Panel,
  PanelBody,
  PanelHeader,
  ShieldIcon,
  SmartphoneIcon,
  Tag,
} from "../ui";
import type { ServerInventory, ServerProfile } from "../../lib/types";

export interface TermuxSetupPanelProps {
  server?: ServerProfile;
  inventory?: ServerInventory;
}

interface SnippetCardProps {
  title: string;
  description: string;
  command: string;
  badge: string;
}

function SnippetCard({ title, description, command, badge }: SnippetCardProps) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(command);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard API may be unavailable in restricted webviews.
    }
  };

  return (
    <div className="flex flex-col gap-2 rounded-[2px] border border-hairline bg-surface p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-display text-[13px] font-bold text-ink">
            {title}
          </span>
          <Tag variant="default">{badge}</Tag>
        </div>
        <Button size="sm" onClick={() => void handleCopy()}>
          {copied ? (
            <>
              <CheckIcon size={12} />
              <span>Kopyalandı</span>
            </>
          ) : (
            <span>Kopyala</span>
          )}
        </Button>
      </div>
      <p className="text-[12px] leading-snug text-ink-secondary">{description}</p>
      <pre className="overflow-x-auto rounded-[2px] border border-term-border bg-term-bg px-2.5 py-2 font-mono text-[11.5px] text-term-ink">
        {command}
      </pre>
    </div>
  );
}

export function TermuxSetupPanel({ server, inventory }: TermuxSetupPanelProps) {
  const [publicKey, setPublicKey] = useState("");
  const trimmedKey = publicKey.trim();
  const escapedKey = trimmedKey.replace(/'/g, "'\\''");
  const keyCopyCmd = trimmedKey
    ? `mkdir -p ~/.ssh && chmod 700 ~/.ssh && printf '%s\\n' '${escapedKey}' >> ~/.ssh/authorized_keys && chmod 600 ~/.ssh/authorized_keys`
    : "mkdir -p ~/.ssh && chmod 700 ~/.ssh && echo 'ssh-ed25519 AAAA...' >> ~/.ssh/authorized_keys && chmod 600 ~/.ssh/authorized_keys";

  const prefixDir = inventory?.prefixDir || "/data/data/com.termux/files/usr";
  const sshPort = server?.port || 8022;

  return (
    <Panel>
      <PanelHeader
        title={
          <span className="inline-flex items-center gap-2">
            <SmartphoneIcon size={14} className="text-accent" />
            <span>TERMUX CİHAZ KURULUM & GÜVENLİK KONTROLÜ</span>
          </span>
        }
        right={
          <Tag variant="accent">
            <Led variant="accent" />
            <span>PORT {sshPort}</span>
          </Tag>
        }
      />

      <PanelBody className="flex flex-col gap-3">
        <AlertStrip variant="protected">
          <ShieldIcon size={15} className="shrink-0 text-status-ok" />
          <div className="text-[12.5px] text-ink">
            <span className="font-semibold">Linux Day-0 Zırhlama Devre Dışı:</span>{" "}
            <span className="text-ink-secondary">
              Termux rootsuz Android alanında çalışır; <span className="font-mono">PermitRootLogin</span>,{" "}
              <span className="font-mono">UFW</span>, <span className="font-mono">Fail2ban</span>,{" "}
              <span className="font-mono">sudo</span> ve <span className="font-mono">unattended-upgrades</span>{" "}
              adımları bu cihazda uygulanmaz.
            </span>
          </div>
        </AlertStrip>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <div className="rounded-[2px] border border-hairline bg-surface p-2.5 font-mono text-[11px]">
            <div className="text-[10px] uppercase tracking-[0.08em] text-ink-muted">
              SSH YAPILANDIRMASI
            </div>
            <div className="mt-1 text-ink">
              {prefixDir}/etc/ssh/sshd_config
            </div>
          </div>
          <div className="rounded-[2px] border border-hairline bg-surface p-2.5 font-mono text-[11px]">
            <div className="text-[10px] uppercase tracking-[0.08em] text-ink-muted">
              VARSAYILAN KULLANICI / PORT
            </div>
            <div className="mt-1 tabular-mono text-ink">
              {server?.username || "u0_aXXX"} · :{sshPort} (passwd ile şifre belirlenir)
            </div>
          </div>
        </div>

        {/* Açık anahtar kopyalama yardımcı komutu */}
        <div className="flex flex-col gap-2 rounded-[2px] border border-hairline bg-surface p-3">
          <label
            htmlFor="termux-pubkey-helper"
            className="font-mono text-[10.5px] uppercase tracking-[0.06em] text-ink-secondary"
          >
            SSH Açık Anahtar (.pub) Yardımcı Komut Üreticisi (Salt-Okunur)
          </label>
          <textarea
            id="termux-pubkey-helper"
            rows={2}
            value={publicKey}
            onChange={(e) => setPublicKey(e.target.value)}
            placeholder="ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAI... kullanici@atolye"
            className="w-full rounded-[2px] border border-hairline bg-card p-2 font-mono text-[11.5px] text-ink placeholder:text-ink-muted focus:border-hard focus:outline-none"
          />
          <SnippetCard
            title="SSH Anahtarı Yetkilendirme"
            description="Bu komutu Termux terminalinde çalıştırarak açık anahtarınızı ~/.ssh/authorized_keys dosyasına ekleyebilirsiniz."
            command={keyCopyCmd}
            badge="authorized_keys"
          />
        </div>

        <SnippetCard
          title="SSH Şifre & Port Kontrolü"
          description="Parola ile bağlantı kullanacaksanız Termux içinde passwd ile şifre belirleyin; kullanıcı adınızı whoami ile doğrulayın."
          command="whoami && passwd && sshd"
          badge="PORT 8022"
        />

        <SnippetCard
          title="Depolama Erişimi"
          description="~/storage/shared ve İndirilenler dizinine erişim için Android depolama iznini bağlar."
          command="termux-setup-storage"
          badge="STORAGE"
        />

        <SnippetCard
          title="Arka Plan & Wake-Lock"
          description="Ekran kapandığında SSH ve runit servislerinin Android tarafından uyutulmasını önler."
          command="termux-wake-lock"
          badge="WAKE-LOCK"
        />

        <SnippetCard
          title="runit Servis Yöneticisi"
          description="nginx, sshd, php-fpm, ttyd gibi servisleri ForgeSSH üzerinden yönetmek için termux-services paketini kurup oturumu yeniden başlatın."
          command="pkg install termux-services"
          badge="SVDIR"
        />
      </PanelBody>
    </Panel>
  );
}
