import { useState, type ReactNode } from "react";
import { QueueToast } from "./QueueToast";
import { Sidebar } from "./Sidebar";
import { Topbar } from "./Topbar";

export function AppShell({ children }: { children: ReactNode }) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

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
          <div className="mx-auto flex max-w-[1180px] flex-col gap-[18px]">
            {children}
          </div>
        </main>
      </div>

      <QueueToast />
    </div>
  );
}
