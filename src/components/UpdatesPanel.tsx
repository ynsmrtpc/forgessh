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

const UPGRADE_RECIPE_ID = "system-apt-upgrade";
const COLLAPSED_COUNT = 5;
const STALE_AFTER_DAYS = 7;

function daysSince(unixSeconds: number): number {
  return Math.max(0, Math.floor((Date.now() / 1000 - unixSeconds) / 86400));
}

function formatRefreshed(unixSeconds: number | null): string {
  if (unixSeconds === null) return "Paket listesi hiç yenilenmemiş";
  const days = daysSince(unixSeconds);
  return days === 0
    ? "Paket listesi bugün yenilendi"
    : `Paket listesi ${days} gün önce yenilendi`;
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
        title="Sistem güncellemeleri"
        right={
          <>
            {securityCount > 0 && (
              <Tag variant="err">{securityCount} güvenlik yaması</Tag>
            )}
            <Button
              size="sm"
              disabled={loading || isExecutingQueue}
              title="Sunucuda apt-get update çalıştırır; paket kurmaz."
              onClick={() => void load(true)}
            >
              <RefreshIcon size={13} className={loading ? "animate-spin" : ""} />
              Listeyi Yenile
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
                    name: `Sistem güncellemesi (${packages.length} paket)`,
                    ports: [],
                    customSteps: status.upgradeCommands,
                  })
                }
              >
                <PlusIcon size={13} />
                {queued ? "Kuyruğa Eklendi" : "Güncellemeyi Kuyruğa Ekle"}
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
              Sunucunun yeniden başlatılması gerekiyor
              {status.rebootPackages.length > 0 &&
                ` (${status.rebootPackages.join(", ")})`}
              . Uygun bir zamanda terminalden{" "}
              <span className="font-mono">sudo reboot</span> çalıştırın.
            </span>
          </div>
        )}
        {status === null ? (
          !error && (
            <span className="text-ink-muted">
              {loading ? "Güncellemeler okunuyor..." : "Henüz okunmadı."}
            </span>
          )
        ) : (
          <>
            <span className={listsStale ? "text-status-warn" : "text-ink-secondary"}>
              {packages.length === 0
                ? "Bekleyen güncelleme yok"
                : `${packages.length} paket güncellenebilir`}
              {" · "}
              {formatRefreshed(status.listsRefreshedAt)}
              {" · "}
              Otomatik güvenlik güncellemesi{" "}
              {status.automaticUpdates ? "açık" : "kapalı"}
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
                      {pkg.security && <Tag variant="err">Güvenlik</Tag>}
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
                    ? "Daha az göster"
                    : `Tümünü göster (${packages.length})`}
                </Button>
              </div>
            )}
          </>
        )}
      </PanelBody>
    </Panel>
  );
}
