import { useEffect, useState } from "react";
import { useI18n } from "../../lib/i18n";
import {
  getNavGroups,
  getVisibleNavItems,
  isTermuxServer,
} from "../../lib/platform";
import type { NavItemSpec, PageId } from "../../lib/types";
import { useAppStore } from "../../store/useAppStore";
import { ChevronDownIcon, Led, PlusIcon } from "../ui";

export interface SidebarProps {
  mobileOpen?: boolean;
  onCloseMobile?: () => void;
}

export function Sidebar({ mobileOpen = false, onCloseMobile }: SidebarProps) {
  const theme = useAppStore((s) => s.theme);
  const toggleTheme = useAppStore((s) => s.toggleTheme);
  const updateCheck = useAppStore((s) => s.updateCheck);
  const activePage = useAppStore((s) => s.activePage);
  const setActivePage = useAppStore((s) => s.setActivePage);
  const servers = useAppStore((s) => s.servers);
  const activeServerId = useAppStore((s) => s.activeServerId);
  const setActiveServerId = useAppStore((s) => s.setActiveServerId);
  const inventories = useAppStore((s) => s.inventories);
  const queue = useAppStore((s) => s.queue);
  const queueFlashTick = useAppStore((s) => s.queueFlashTick);
  const { t, nav } = useI18n();

  const [flashing, setFlashing] = useState(false);

  useEffect(() => {
    if (queueFlashTick === 0) return;
    setFlashing(true);
    const timer = setTimeout(() => setFlashing(false), 350);
    return () => clearTimeout(timer);
  }, [queueFlashTick]);

  const activeServer =
    servers.find((srv) => srv.id === activeServerId) ?? servers[0];
  const activeInventory = activeServer ? inventories[activeServer.id] : undefined;
  const isTermux = isTermuxServer(activeServer, activeInventory);
  const navGroups = getNavGroups(isTermux);
  const settingsItem = getVisibleNavItems(isTermux).find(
    (item) => item.id === "settings"
  );

  const handleNavigate = (pageId: PageId) => {
    setActivePage(pageId);
    onCloseMobile?.();
  };

  const renderNavItem = (item: NavItemSpec) => {
    const isActive = activePage === item.id;
    return (
      <button
        key={item.id}
        type="button"
        onClick={() => handleNavigate(item.id)}
        aria-current={isActive ? "page" : undefined}
        className={`flex h-[30px] w-full shrink-0 cursor-pointer items-center justify-between rounded-[2px] border-l-2 pl-2 pr-2 text-left text-[13px] transition-colors duration-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent ${
          isActive
            ? "border-l-accent bg-card font-semibold text-ink"
            : "border-l-transparent text-ink-secondary hover:bg-hover hover:text-ink"
        }`}
      >
        <span className="flex min-w-0 items-baseline gap-2.5">
          <span className="tabular-mono text-[11px] font-normal text-ink-muted">
            {item.index}
          </span>
          <span className="truncate">{nav(item.id, isTermux).label}</span>
        </span>

        {item.id === "queue" && (
          <span
            className={`tabular-mono rounded-[2px] px-1 text-[11px] transition-colors duration-150 ${
              flashing
                ? "bg-ink text-card"
                : queue.length > 0
                  ? "bg-accent font-semibold text-accent-ink"
                  : "text-ink-muted"
            }`}
          >
            [ {queue.length} ]
          </span>
        )}

        {item.id === "settings" && updateCheck?.updateAvailable && (
          <Led variant="accent" title={t("sidebar.updateAvailable")} />
        )}
      </button>
    );
  };

  return (
    <aside
      aria-label={t("sidebar.ariaLabel")}
      className={`z-40 flex w-[232px] min-w-[232px] flex-col border-r border-hairline bg-sidebar transition-transform duration-150 max-[820px]:fixed max-[820px]:inset-y-0 max-[820px]:left-0 ${
        mobileOpen
          ? "max-[820px]:translate-x-0"
          : "max-[820px]:-translate-x-full"
      }`}
    >
      {/* Marka: üst çubukla aynı yükseklikte */}
      <div className="flex h-[52px] shrink-0 items-center gap-2 px-4">
        <img
          src="/logo.png"
          alt=""
          className="h-[22px] w-[22px] rounded-[2px] object-cover"
        />
        <span className="font-display text-[14px] font-bold tracking-[0.01em] text-ink">
          ForgeSSH
        </span>
      </div>

      {/* Sunucu değiştirici */}
      <div className="shrink-0 px-3 pb-3">
        {servers.length === 0 ? (
          <button
            type="button"
            onClick={() => handleNavigate("vault")}
            className="flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-[2px] border border-hairline bg-card px-2.5 py-2 text-[12.5px] font-semibold text-ink transition-colors duration-100 hover:border-hard focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
          >
            <PlusIcon size={13} />
            <span>{t("sidebar.addServer")}</span>
          </button>
        ) : (
          <div className="relative">
            <select
              aria-label={t("sidebar.selectServerAria")}
              value={activeServerId}
              onChange={(e) => setActiveServerId(e.target.value)}
              className="w-full cursor-pointer appearance-none truncate rounded-[2px] border border-hairline bg-card py-[7px] pl-2.5 pr-7 text-[13px] font-semibold text-ink hover:border-hard focus:outline focus:outline-2 focus:outline-offset-[1px] focus:outline-accent"
            >
              {servers.map((srv) => {
                const sameName = servers.some(
                  (other) => other.id !== srv.id && other.name === srv.name
                );
                return (
                  <option key={srv.id} value={srv.id}>
                    {sameName ? `${srv.name} · ${srv.host}` : srv.name}
                  </option>
                );
              })}
            </select>
            <ChevronDownIcon
              size={12}
              className="pointer-events-none absolute right-[9px] top-1/2 -translate-y-1/2 text-ink-secondary"
            />
          </div>
        )}
      </div>

      <nav
        aria-label={t("sidebar.navAria")}
        className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-3 pb-3"
      >
        {navGroups.map((group) => (
          <div key={group.id} className="flex flex-col gap-px">
            {group.id !== "home" && (
              <div className="px-2.5 pb-1 text-[11.5px] text-ink-muted">
                {t(`sidebar.group.${group.id}`)}
              </div>
            )}
            {group.items.map(renderNavItem)}
          </div>
        ))}
      </nav>

      <div className="flex shrink-0 flex-col gap-px border-t border-hairline px-3 py-2">
        {settingsItem && renderNavItem(settingsItem)}
        <button
          type="button"
          onClick={toggleTheme}
          aria-label={t("sidebar.themeAria")}
          className="flex h-[30px] w-full cursor-pointer items-center justify-between rounded-[2px] px-2.5 text-[12.5px] text-ink-secondary transition-colors duration-100 hover:bg-hover hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
        >
          <span>
            {t("sidebar.theme")}:{" "}
            {theme === "atolye"
              ? t("sidebar.themeWorkshop")
              : t("sidebar.themeCarbon")}
          </span>
          <span className="font-mono text-[11px] text-ink-muted">T</span>
        </button>
      </div>
    </aside>
  );
}
