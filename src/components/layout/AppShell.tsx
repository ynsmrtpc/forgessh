import { useState, type ReactNode } from "react";
import { useI18n } from "../../lib/i18n";
import { useAppStore } from "../../store/useAppStore";
import { HostKeyChangePanel } from "../HostKeyChangePanel";
import { AlertStrip, Button, DownloadIcon, Tag } from "../ui";
import { QueueToast } from "./QueueToast";
import { Sidebar } from "./Sidebar";
import { Topbar } from "./Topbar";

export function AppShell({ children }: { children: ReactNode }) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const activePage = useAppStore((s) => s.activePage);
  const setActivePage = useAppStore((s) => s.setActivePage);
  const updateCheck = useAppStore((s) => s.updateCheck);
  const dismissedUpdateVersion = useAppStore((s) => s.dismissedUpdateVersion);
  const dismissUpdateBanner = useAppStore((s) => s.dismissUpdateBanner);
  const { t } = useI18n();

  const showUpdateBanner =
    Boolean(updateCheck?.updateAvailable) &&
    activePage !== "settings" &&
    dismissedUpdateVersion !== updateCheck?.latestVersion;

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-canvas text-ink">
      {mobileMenuOpen && (
        <div
          aria-hidden="true"
          onClick={() => setMobileMenuOpen(false)}
          className="fixed inset-0 z-30 hidden bg-ink/55 max-[820px]:block"
        />
      )}

      <Sidebar
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="flex h-screen min-w-0 flex-1 flex-col overflow-hidden">
        <Topbar onOpenMobileMenu={() => setMobileMenuOpen(true)} />

        <main className="flex-1 overflow-y-auto px-6 pb-9 pt-5 max-[820px]:p-[14px]">
          <div className="mx-auto flex max-w-[1180px] flex-col gap-5">
            {showUpdateBanner && updateCheck && (
              <AlertStrip
                variant="warn"
                right={
                  <div className="flex shrink-0 items-center gap-2">
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={() => setActivePage("settings")}
                    >
                      <DownloadIcon size={13} />
                      <span>{t("updateBanner.action")}</span>
                    </Button>
                    <Button
                      size="sm"
                      onClick={() =>
                        dismissUpdateBanner(updateCheck.latestVersion)
                      }
                    >
                      {t("updateBanner.dismiss")}
                    </Button>
                  </div>
                }
              >
                <Tag variant="accent">{t("updateBanner.badge")}</Tag>
                <span className="text-[12.5px] text-ink">
                  {t("updateBanner.message")}{" "}
                  <strong className="font-mono tabular-nums">
                    v{updateCheck.currentVersion} → v{updateCheck.latestVersion}
                  </strong>
                </span>
              </AlertStrip>
            )}
            <HostKeyChangePanel />
            {children}
          </div>
        </main>
      </div>

      <QueueToast />
    </div>
  );
}
