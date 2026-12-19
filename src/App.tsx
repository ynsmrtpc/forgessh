import { useEffect } from "react";
import { AppShell } from "./components/layout/AppShell";
import { useHotkeys } from "./hooks/useHotkeys";
import { isTermuxServer } from "./lib/platform";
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
import { WebStackPage } from "./pages/WebStackPage";
import { useAppStore } from "./store/useAppStore";

export default function App() {
  const activePage = useAppStore((s) => s.activePage);
  const setActivePage = useAppStore((s) => s.setActivePage);
  const servers = useAppStore((s) => s.servers);
  const activeServerId = useAppStore((s) => s.activeServerId);
  const inventories = useAppStore((s) => s.inventories);
  const bootstrap = useAppStore((s) => s.bootstrap);
  useHotkeys();

  const activeServer =
    servers.find((srv) => srv.id === activeServerId) ?? servers[0];
  const activeInventory = activeServer ? inventories[activeServer.id] : undefined;
  const isTermux = isTermuxServer(activeServer, activeInventory);

  useEffect(() => {
    void bootstrap();
  }, [bootstrap]);

  useEffect(() => {
    if (isTermux && activePage === "docker") {
      setActivePage("overview");
    }
  }, [isTermux, activePage, setActivePage]);

  return (
    <AppShell>
      {activePage === "overview" && <OverviewPage />}
      {activePage === "catalog" && <CatalogPage />}
      {activePage === "profiles" && <ProfilesPage />}
      {activePage === "queue" && <QueuePage />}
      {activePage === "terminal" && <TerminalPage />}
      {activePage === "vault" && <VaultHardeningPage />}
      {activePage === "docker" && !isTermux && <DockerPage />}
      {activePage === "webstack" && <WebStackPage />}
      {activePage === "cron" && <CronPage />}
      {activePage === "systemd" && <SystemdPage />}
      {activePage === "files" && <FilesPage />}
      {activePage === "settings" && <SettingsPage />}
    </AppShell>
  );
}
