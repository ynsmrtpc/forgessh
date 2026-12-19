import { useI18n } from "../../lib/i18n";
import { getVisibleNavItems, isTermuxServer } from "../../lib/platform";
import { useAppStore } from "../../store/useAppStore";
import { Led, Tag } from "../ui";

export interface TopbarProps {
  onOpenMobileMenu?: () => void;
}

export function Topbar({ onOpenMobileMenu }: TopbarProps) {
  const activePage = useAppStore((s) => s.activePage);
  const setActivePage = useAppStore((s) => s.setActivePage);
  const servers = useAppStore((s) => s.servers);
  const activeServerId = useAppStore((s) => s.activeServerId);
  const inventories = useAppStore((s) => s.inventories);
  const queue = useAppStore((s) => s.queue);
  const updateCheck = useAppStore((s) => s.updateCheck);
  const { t, nav } = useI18n();

  const activeServer =
    servers.find((srv) => srv.id === activeServerId) ?? servers[0];
  const activeInventory = activeServer ? inventories[activeServer.id] : undefined;
  const isTermux = isTermuxServer(activeServer, activeInventory);
  const navItems = getVisibleNavItems(isTermux);
  const currentNav =
    navItems.find((item) => item.id === activePage) ?? navItems[0];

  const hasQueueItems = queue.length > 0;

  return (
    <header className="flex h-[52px] min-h-[52px] items-center justify-between gap-3 border-b border-hairline bg-surface px-5">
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

        <div className="flex items-center gap-2 overflow-hidden whitespace-nowrap text-[13px]">
          <span className="font-mono text-[12px] font-semibold text-accent tabular-mono">
            {currentNav.index}
          </span>
          <span className="text-hairline" aria-hidden="true">
            /
          </span>
          <h1 className="truncate font-display text-[13px] font-bold uppercase tracking-[0.06em] text-ink">
            {nav(currentNav.id, isTermux).shortTitle}
          </h1>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-[10px]">
        {activeServer ? (
          <div className="flex items-center gap-[7px] rounded-[2px] border border-hairline bg-card px-[10px] py-[5px] font-mono text-[11px] text-ink tabular-mono max-[820px]:hidden">
            <Led variant={activeServer.connected ? "ok" : "err"} />
            <span>
              SSHv2 · {activeServer.username}@{activeServer.host}:
              {activeServer.port}
            </span>
            {isTermux && (
              <Tag variant="accent" className="px-[5px] py-0 text-[9.5px]">
                {t("termux.badge")}
              </Tag>
            )}
          </div>
        ) : (
          <div className="flex items-center gap-[7px] rounded-[2px] border border-hairline bg-card px-[10px] py-[5px] font-mono text-[11px] text-ink-muted tabular-mono max-[820px]:hidden">
            <Led variant="err" />
            <span>{t("topbar.noServer")}</span>
          </div>
        )}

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
              : "border-hard bg-card text-ink hover:bg-hover"
          }`}
        >
          <span>
            {t("topbar.queue")} <span className="tabular-mono">[ {queue.length} ]</span> ↗
          </span>
          <span className="rounded-[2px] border border-current px-1 py-[1px] font-mono text-[10px] leading-none opacity-80">
            [Q]
          </span>
        </button>
      </div>
    </header>
  );
}
