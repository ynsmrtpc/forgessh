import { useEffect } from "react";
import { AppShell } from "./components/layout/AppShell";
import { useHotkeys } from "./hooks/useHotkeys";
import { CatalogPage } from "./pages/CatalogPage";
import { CronPage } from "./pages/CronPage";
import { DockerPage } from "./pages/DockerPage";
import { FilesPage } from "./pages/FilesPage";
import { OverviewPage } from "./pages/OverviewPage";
import { ProfilesPage } from "./pages/ProfilesPage";
import { QueuePage } from "./pages/QueuePage";
import { SettingsPage } from "./pages/SettingsPage";
import { SystemdPage } from "./pages/SystemdPage";
import { TerminalPage } from "./pages/TerminalPage";
import { VaultHardeningPage } from "./pages/VaultHardeningPage";
import { useAppStore } from "./store/useAppStore";

export default function App() {
  const activePage = useAppStore((s) => s.activePage);
  const bootstrap = useAppStore((s) => s.bootstrap);
  useHotkeys();

  useEffect(() => {
    void bootstrap();
  }, [bootstrap]);

  return (
    <AppShell>
      {activePage === "overview" && <OverviewPage />}
      {activePage === "catalog" && <CatalogPage />}
      {activePage === "profiles" && <ProfilesPage />}
      {activePage === "queue" && <QueuePage />}
      {activePage === "terminal" && <TerminalPage />}
      {activePage === "vault" && <VaultHardeningPage />}
      {activePage === "docker" && <DockerPage />}
      {activePage === "cron" && <CronPage />}
      {activePage === "systemd" && <SystemdPage />}
      {activePage === "files" && <FilesPage />}
      {activePage === "settings" && <SettingsPage />}
    </AppShell>
  );
}
