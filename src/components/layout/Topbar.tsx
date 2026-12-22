import { useI18n } from "../../lib/i18n";
import { isTermuxServer } from "../../lib/platform";
import { useAppStore } from "../../store/useAppStore";
import { Led, Tag } from "../ui";

export interface TopbarProps {
  onOpenMobileMenu?: () => void;
}

export function Topbar({ onOpenMobileMenu }: TopbarProps) {
  const setActivePage = useAppStore((s) => s.setActivePage);
  const servers = useAppStore((s) => s.servers);
  const activeServerId = useAppStore((s) => s.activeServerId);
  const inventories = useAppStore((s) => s.inventories);
  const queue = useAppStore((s) => s.queue);
  const updateCheck = useAppStore((s) => s.updateCheck);
  const { t } = useI18n();

  const activeServer =
    servers.find((srv) => srv.id === activeServerId) ?? servers[0];
  const activeInventory = activeServer ? inventories[activeServer.id] : undefined;
  const isTermux = isTermuxServer(activeServer, activeInventory);
  const hasQueueItems = queue.length > 0;

  return (
    <header className="flex h-[52px] min-h-[52px] items-center justify-between gap-3 border-b border-hairline bg-canvas px-6">
      <div className="flex min-w-0 items-center gap-3">
        {onOpenMobileMenu && (
          <button
            type="button"
            onClick={onOpenMobileMenu}
            aria-label={t("topbar.openMenuAria")}
            className="hidden cursor-pointer items-center justify-center rounded-[2px] border border-hairline bg-card px-2 py-[5px] text-ink hover:border-hard max-[820px]:inline-flex"
          >
            <svg
              width="16"
              height="16"
              viewBox="0 0 16 16"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="square"
            >
              <path d="M2 4h12M2 8h12M2 12h12" />
            </svg>
          </button>
        )}

        {activeServer ? (
          <div className="flex min-w-0 items-center gap-2 text-[12.5px] text-ink-secondary">
            <Led variant={activeServer.connected ? "ok" : "warn"} />
            <span>
              {activeServer.connected
                ? t("sidebar.connected")
                : t("sidebar.ready")}
            </span>
            <span className="tabular-mono truncate text-[12px] text-ink-muted">
              {activeServer.username}@{activeServer.host}:{activeServer.port}
            </span>
            {isTermux && <Tag variant="default">{t("termux.badge")}</Tag>}
          </div>
        ) : (
          <span className="text-[12.5px] text-ink-muted">
            {t("topbar.noServer")}
          </span>
        )}
      </div>

      <div className="flex shrink-0 items-center gap-[10px]">
        {updateCheck?.updateAvailable && (
          <button
            type="button"
            onClick={() => setActivePage("settings")}
            title={t("topbar.updateBtnTitle")}
            className="inline-flex cursor-pointer items-center gap-[6px] rounded-[2px] border border-accent bg-card px-[10px] py-[6px] font-mono text-[11px] font-semibold text-accent transition-colors duration-100 hover:bg-hover"
          >
            <Led variant="accent" />
            <span className="tabular-mono">
              {t("topbar.updateBtn")} v{updateCheck.latestVersion} ↗
            </span>
          </button>
        )}

        <button
          type="button"
          onClick={() => setActivePage("queue")}
          title={t("topbar.queueTitle")}
          className={`inline-flex cursor-pointer items-center gap-2 rounded-[2px] border px-3 py-[6px] font-mono text-[11.5px] font-semibold transition-[background-color,border-color,color,transform] duration-100 active:translate-y-[1px] ${
            hasQueueItems
              ? "border-accent bg-accent text-accent-ink hover:border-accent-hover hover:bg-accent-hover"
              : "border-hairline bg-card text-ink hover:border-hard"
          }`}
        >
          <span>
            {t("topbar.queue")} <span className="tabular-mono">[ {queue.length} ]</span> ↗
          </span>
          <span className="font-mono text-[11px] leading-none opacity-60">
            [Q]
          </span>
        </button>
      </div>
    </header>
  );
}
