import { useCallback, useEffect, useRef, useState } from "react";
import { ipcGetUpdateStatus, isTauriRuntime } from "../lib/ipc";
import type { UpdateStatus } from "../lib/types";
import { useAppStore } from "../store/useAppStore";
import {
  AlertIcon,
  Button,
  Panel,
  PanelBody,
  PanelHeader,
  PlusIcon,
  RefreshIcon,
  Tag,
} from "./ui";
import { tr } from "../lib/tr";

const UPGRADE_RECIPE_ID = "system-apt-upgrade";
const COLLAPSED_COUNT = 5;
const STALE_AFTER_DAYS = 7;

function daysSince(unixSeconds: number): number {
  return Math.max(0, Math.floor((Date.now() / 1000 - unixSeconds) / 86400));
}

function formatRefreshed(unixSeconds: number | null): string {
  if (unixSeconds === null) return tr("Paket listesi hiç yenilenmemiş");
  const days = daysSince(unixSeconds);
  return days === 0
    ? tr("Paket listesi bugün yenilendi")
    : tr("Paket listesi {0} gün önce yenilendi", days);
}

interface UpdatesPanelProps {
  serverId: string;
  /** Envanter her tarandığında (kurulumlardan sonra dahil) durum yeniden okunur. */
  scannedAt: string;
}

export function UpdatesPanel({ serverId, scannedAt }: UpdatesPanelProps) {
  const queued = useAppStore((s) =>
    s.queue.some((item) => item.recipeId === UPGRADE_RECIPE_ID)
  );
  const isExecutingQueue = useAppStore((s) => s.isExecutingQueue);
  const addToQueue = useAppStore((s) => s.addToQueue);

  const [status, setStatus] = useState<UpdateStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const requestId = useRef(0);

  const load = useCallback(
    async (refresh: boolean) => {
      const id = ++requestId.current;
      setLoading(true);
      setError(null);
      try {
        const next = await ipcGetUpdateStatus(serverId, refresh);
        if (id === requestId.current) setStatus(next);
      } catch (err) {
        if (id === requestId.current) setError(String(err));
      } finally {
        if (id === requestId.current) setLoading(false);
      }
    },
    [serverId]
  );

  useEffect(() => {
    setStatus(null);
    setExpanded(false);
  }, [serverId]);

  useEffect(() => {
    if (isTauriRuntime()) void load(false);
    return () => {
      requestId.current += 1;
    };
  }, [load, scannedAt]);

  if (status && !status.supported) return null;

  const packages = status?.packages ?? [];
  const securityCount = packages.filter((p) => p.security).length;
  const visible = expanded ? packages : packages.slice(0, COLLAPSED_COUNT);
  const listsStale =
    status !== null &&
    (status.listsRefreshedAt === null ||
      daysSince(status.listsRefreshedAt) >= STALE_AFTER_DAYS);

  return (
    <Panel>
      <PanelHeader
        title={tr("Sistem güncellemeleri")}
        right={
          <>
            {securityCount > 0 && (
              <Tag variant="err">{tr("{0} güvenlik yaması", securityCount)}</Tag>
            )}
            <Button
              size="sm"
              disabled={loading || isExecutingQueue}
              title={tr("Sunucuda apt-get update çalıştırır; paket kurmaz.")}
              onClick={() => void load(true)}
            >
              <RefreshIcon size={13} className={loading ? "animate-spin" : ""} />
              {tr("Listeyi Yenile")}
            </Button>
            {packages.length > 0 && status && (
              <Button
                size="sm"
                variant={queued ? "default" : "primary"}
                disabled={queued}
                onClick={() =>
                  addToQueue({
                    id: UPGRADE_RECIPE_ID,
                    recipeId: UPGRADE_RECIPE_ID,
                    name: tr("Sistem güncellemesi ({0} paket)", packages.length),
                    ports: [],
                    customSteps: status.upgradeCommands,
                  })
                }
              >
                <PlusIcon size={13} />
                {queued ? tr("Kuyruğa Eklendi") : tr("Güncellemeyi Kuyruğa Ekle")}
              </Button>
            )}
          </>
        }
      />
      <PanelBody className="flex flex-col gap-3 text-[12.5px]">
        {error && (
          <div className="flex items-start gap-2 text-status-err">
            <AlertIcon size={14} className="mt-0.5 shrink-0" />
            <span>{error}</span>
          </div>
        )}
        {status?.rebootRequired && (
          <div className="flex items-start gap-2 text-status-warn">
            <AlertIcon size={14} className="mt-0.5 shrink-0" />
            <span>
              {tr("Sunucunun yeniden başlatılması gerekiyor")}
              {status.rebootPackages.length > 0 &&
                ` (${status.rebootPackages.join(", ")})`}
              {tr(". Uygun bir zamanda terminalden")}{" "}
              <span className="font-mono">sudo reboot</span>{" "}{tr("çalıştırın.")}
            </span>
          </div>
        )}
        {status === null ? (
          !error && (
            <span className="text-ink-muted">
              {loading ? tr("Güncellemeler okunuyor...") : tr("Henüz okunmadı.")}
            </span>
          )
        ) : (
          <>
            <span className={listsStale ? "text-status-warn" : "text-ink-secondary"}>
              {tr("{0} · {1} · Otomatik güvenlik güncellemesi {2}", packages.length === 0
                ? tr("Bekleyen güncelleme yok")
                : tr("{0} paket güncellenebilir", packages.length), formatRefreshed(status.listsRefreshedAt), status.automaticUpdates ? tr("açık") : tr("kapalı"))}
            </span>
            {packages.length > 0 && (
              <ul className="divide-y divide-hairline border-y border-hairline font-mono text-[12px]">
                {visible.map((pkg) => (
                  <li
                    key={pkg.name}
                    className="flex flex-wrap items-center justify-between gap-2 py-1.5"
                  >
                    <span className="flex items-center gap-2 text-ink">
                      {pkg.name}
                      {pkg.security && <Tag variant="err">{tr("Güvenlik")}</Tag>}
                    </span>
                    <span className="break-all text-ink-secondary">
                      {pkg.currentVersion ?? "yeni"} → {pkg.newVersion}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            {packages.length > COLLAPSED_COUNT && (
              <div>
                <Button
                  size="sm"
                  variant="quiet"
                  onClick={() => setExpanded((v) => !v)}
                >
                  {expanded
                    ? tr("Daha az göster")
                    : tr("Tümünü göster ({0})", packages.length)}
                </Button>
              </div>
            )}
          </>
        )}
      </PanelBody>
    </Panel>
  );
}
