import { useEffect, useState } from "react";
import { useI18n } from "../../lib/i18n";
import { NAV_ITEMS } from "../../lib/types";
import { useAppStore } from "../../store/useAppStore";
import { ChevronDownIcon, Led, LockIcon, PlusIcon } from "../ui";

export interface SidebarProps {
  mobileOpen?: boolean;
  onCloseMobile?: () => void;
}

export function Sidebar({ mobileOpen = false, onCloseMobile }: SidebarProps) {
  const theme = useAppStore((s) => s.theme);
  const setTheme = useAppStore((s) => s.setTheme);
  const activePage = useAppStore((s) => s.activePage);
  const setActivePage = useAppStore((s) => s.setActivePage);
  const servers = useAppStore((s) => s.servers);
  const activeServerId = useAppStore((s) => s.activeServerId);
  const setActiveServerId = useAppStore((s) => s.setActiveServerId);
  const queue = useAppStore((s) => s.queue);
  const queueFlashTick = useAppStore((s) => s.queueFlashTick);
  const { locale, setLocale, t, nav } = useI18n();

  const [flashing, setFlashing] = useState(false);

  useEffect(() => {
    if (queueFlashTick === 0) return;
    setFlashing(true);
    const timer = setTimeout(() => setFlashing(false), 350);
    return () => clearTimeout(timer);
  }, [queueFlashTick]);

  const activeServer =
    servers.find((srv) => srv.id === activeServerId) ?? servers[0];

  const handleNavigate = (pageId: (typeof NAV_ITEMS)[number]["id"]) => {
    setActivePage(pageId);
    onCloseMobile?.();
  };

  return (
    <aside
      aria-label={t("sidebar.ariaLabel")}
      className={`z-40 flex w-[256px] min-w-[256px] flex-col justify-between border-r border-hairline bg-sidebar transition-transform duration-150 max-[820px]:fixed max-[820px]:inset-y-0 max-[820px]:left-0 ${
        mobileOpen
          ? "max-[820px]:translate-x-0"
          : "max-[820px]:-translate-x-full"
      }`}
    >
      <div className="flex min-h-0 flex-1 flex-col">
        {/* Top Brand + Server Switcher */}
        <div className="border-b border-hairline px-[14px] pb-3 pt-[14px]">
          <div className="mb-[14px] flex items-center justify-between">
            <div className="flex items-center gap-2">
              <img
                src="/logo.png"
                alt="ForgeSSH"
                className="h-[24px] w-[24px] rounded-[2px] border border-hard object-cover"
              />
              <span className="font-display text-[14px] font-extrabold tracking-[0.08em] text-ink">
                FORGESSH
              </span>
            </div>
            <span className="rounded-[2px] border border-hairline bg-surface px-[5px] py-[2px] font-mono text-[10px] font-semibold text-ink-secondary">
              v0.1
            </span>
          </div>

          <div className="mb-[6px] flex items-center justify-between font-display text-[10px] font-bold uppercase tracking-[0.09em] text-ink-muted">
            <span>{t("sidebar.activeServer")}</span>
            {activeServer && (
              <span className="inline-flex items-center gap-[5px] font-mono text-[10px] font-medium text-ink-secondary">
                <Led variant={activeServer.connected ? "ok" : "err"} />
                {activeServer.connected
                  ? t("sidebar.connected")
                  : t("sidebar.ready")}
              </span>
            )}
          </div>

          {servers.length === 0 ? (
            <div className="mb-2 flex flex-col gap-2 rounded-[2px] border border-hairline bg-surface px-[10px] py-[9px]">
              <span className="font-mono text-[11px] text-ink-muted">
                {t("sidebar.noServers")}
              </span>
              <button
                type="button"
                onClick={() => handleNavigate("vault")}
                className="inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-[2px] border border-hard bg-card px-2.5 py-1.5 font-display text-[11px] font-bold uppercase tracking-[0.06em] text-accent transition-colors duration-100 hover:bg-hover focus:outline focus:outline-2 focus:outline-offset-[1px] focus:outline-accent"
              >
                <PlusIcon size={12} />
                <span>{t("sidebar.addServer")}</span>
              </button>
            </div>
          ) : (
            <div className="relative mb-2">
              <select
                aria-label={t("sidebar.selectServerAria")}
                value={activeServerId}
                onChange={(e) => setActiveServerId(e.target.value)}
                className="w-full cursor-pointer appearance-none rounded-[2px] border border-hard bg-card py-2 pl-[10px] pr-7 font-mono text-[12px] font-semibold text-ink focus:outline focus:outline-2 focus:outline-offset-[1px] focus:outline-accent"
              >
                {servers.map((srv) => (
                  <option key={srv.id} value={srv.id}>
                    {srv.name} · {srv.host}
                  </option>
                ))}
              </select>
              <ChevronDownIcon
                size={12}
                className="pointer-events-none absolute right-[9px] top-1/2 -translate-y-1/2 text-ink-secondary"
              />
            </div>
          )}

          {activeServer && (
            <div className="flex flex-col gap-[3px] rounded-[2px] border border-hairline bg-surface px-[9px] py-[7px] font-mono text-[11px] text-ink-secondary tabular-mono">
              <div className="flex justify-between gap-2">
                <span>{t("sidebar.os")}</span>
                <span className="truncate font-medium text-ink">
                  {activeServer.osLabel}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span>{t("sidebar.arch")}</span>
                <span className="truncate font-medium text-ink">
                  {activeServer.arch}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span>{t("sidebar.ram")}</span>
                <span className="truncate font-medium text-ink">
                  {activeServer.ramTotalMb} MB
                  {activeServer.swapTotalMb > 0
                    ? ` · ${activeServer.swapTotalMb} SWP`
                    : ""}
                </span>
              </div>
            </div>
          )}
        </div>

        {/* Navigation List (01 - 10) */}
        <nav
          aria-label={t("sidebar.navAria")}
          className="flex flex-1 flex-col gap-[3px] overflow-y-auto px-[10px] py-3"
        >
          <div className="mb-1 px-[6px] font-display text-[10px] font-bold uppercase tracking-[0.09em] text-ink-muted">
            {t("sidebar.workspace")}
          </div>

          {NAV_ITEMS.map((item) => {
            const isActive = activePage === item.id;
            const isQueue = item.id === "queue";
            const isTerminal = item.id === "terminal";

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavigate(item.id)}
                aria-current={isActive ? "page" : undefined}
                className={`flex w-full cursor-pointer items-center justify-between rounded-[2px] border px-[10px] py-2 text-left font-sans text-[13px] transition-[background-color,color,border-color] duration-100 ${
                  isActive
                    ? "border-hard bg-card font-semibold text-ink"
                    : "border-transparent bg-transparent font-medium text-ink-secondary hover:bg-hover hover:text-ink"
                }`}
              >
                <span className="flex items-center gap-[9px]">
                  <span
                    className={`font-mono text-[11px] font-semibold ${
                      isActive ? "text-accent" : "text-ink-muted"
                    }`}
                  >
                    {item.index}
                  </span>
                  <span>{nav(item.id).label}</span>
                </span>

                {isQueue && (
                  <span
                    className={`rounded-[2px] px-[6px] py-[1px] font-mono text-[11px] font-semibold tracking-[0.02em] tabular-mono transition-colors duration-150 ${
                      flashing
                        ? "bg-ink text-card"
                        : queue.length > 0
                          ? "bg-accent text-accent-ink"
                          : "border border-hairline bg-surface text-ink-muted"
                    }`}
                  >
                    [ {queue.length} ]
                  </span>
                )}

                {isTerminal && activeServer && (
                  <Led
                    variant={activeServer.connected ? "ok" : "err"}
                    title={
                      activeServer.connected
                        ? t("sidebar.sshReady")
                        : t("sidebar.sshDisconnected")
                    }
                  />
                )}
              </button>
            );
          })}
        </nav>
      </div>

      {/* Footer: Vault Strip + Language & Theme Switch */}
      <div className="flex flex-col gap-[10px] border-t border-hairline bg-sidebar px-[14px] py-3">
        <div className="flex items-center gap-[6px] rounded-[2px] border border-hairline bg-surface px-2 py-[6px] font-mono text-[10px] font-medium text-ink-secondary">
          <LockIcon size={12} className="text-ink-secondary" />
          <span className="truncate">{t("sidebar.localVault")}</span>
        </div>

        <div className="flex flex-col gap-[5px]">
          <div className="flex items-center justify-between font-display text-[10px] font-bold uppercase tracking-[0.09em] text-ink-muted">
            <span>{t("sidebar.lang")}</span>
          </div>
          <div
            role="group"
            aria-label={t("sidebar.langAria")}
            className="grid grid-cols-2 overflow-hidden rounded-[2px] border border-hard bg-surface"
          >
            <button
              type="button"
              onClick={() => setLocale("tr")}
              aria-pressed={locale === "tr"}
              className={`cursor-pointer border-0 px-2 py-[6px] font-display text-[10px] font-bold uppercase tracking-[0.08em] transition-colors duration-100 ${
                locale === "tr"
                  ? "bg-ink text-card"
                  : "bg-transparent text-ink-secondary hover:text-ink"
              }`}
            >
              {t("sidebar.langTr")}
            </button>
            <button
              type="button"
              onClick={() => setLocale("en")}
              aria-pressed={locale === "en"}
              className={`cursor-pointer border-0 border-l border-hairline px-2 py-[6px] font-display text-[10px] font-bold uppercase tracking-[0.08em] transition-colors duration-100 ${
                locale === "en"
                  ? "bg-ink text-card"
                  : "bg-transparent text-ink-secondary hover:text-ink"
              }`}
            >
              {t("sidebar.langEn")}
            </button>
          </div>
        </div>

        <div className="flex flex-col gap-[5px]">
          <div className="flex items-center justify-between font-display text-[10px] font-bold uppercase tracking-[0.09em] text-ink-muted">
            <span>{t("sidebar.theme")}</span>
            <span className="rounded-[2px] border border-hairline bg-surface px-1 py-[1px] font-mono text-[9.5px] font-semibold text-ink-secondary">
              [T]
            </span>
          </div>
          <div
            role="group"
            aria-label={t("sidebar.themeAria")}
            className="grid grid-cols-2 overflow-hidden rounded-[2px] border border-hard bg-surface"
          >
            <button
              type="button"
              onClick={() => setTheme("atolye")}
              aria-pressed={theme === "atolye"}
              className={`cursor-pointer border-0 px-2 py-[6px] font-display text-[10px] font-bold uppercase tracking-[0.08em] transition-colors duration-100 ${
                theme === "atolye"
                  ? "bg-ink text-card"
                  : "bg-transparent text-ink-secondary hover:text-ink"
              }`}
            >
              {t("sidebar.themeWorkshop")}
            </button>
            <button
              type="button"
              onClick={() => setTheme("karbon")}
              aria-pressed={theme === "karbon"}
              className={`cursor-pointer border-0 border-l border-hairline px-2 py-[6px] font-display text-[10px] font-bold uppercase tracking-[0.08em] transition-colors duration-100 ${
                theme === "karbon"
                  ? "bg-ink text-card"
                  : "bg-transparent text-ink-secondary hover:text-ink"
              }`}
            >
              {t("sidebar.themeCarbon")}
            </button>
          </div>
        </div>
      </div>
    </aside>
  );
}
