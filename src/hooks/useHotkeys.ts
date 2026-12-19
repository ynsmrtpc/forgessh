import { useEffect } from "react";
import { getVisibleNavItems, isTermuxServer } from "../lib/platform";
import { useAppStore } from "../store/useAppStore";

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }
  const tag = target.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") {
    return true;
  }
  return target.isContentEditable;
}

/**
 * Global klavye kısayollarını (Q, T, 1..9, 0) aktif sunucu tipinin görünür menü sırasına göre dinler.
 */
export function useHotkeys(): void {
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) {
        return;
      }
      if (isEditableTarget(event.target)) {
        return;
      }

      const {
        servers,
        activeServerId,
        inventories,
        setActivePage,
        toggleTheme,
      } = useAppStore.getState();
      const key = event.key;

      if (key === "q" || key === "Q") {
        event.preventDefault();
        setActivePage("queue");
        return;
      }

      if (key === "t" || key === "T") {
        event.preventDefault();
        toggleTheme();
        return;
      }

      const digitIndex =
        key >= "1" && key <= "9"
          ? Number(key) - 1
          : key === "0"
            ? 9
            : -1;
      if (digitIndex >= 0) {
        const activeServer =
          servers.find((srv) => srv.id === activeServerId) ?? servers[0];
        const activeInventory = activeServer
          ? inventories[activeServer.id]
          : undefined;
        const navItems = getVisibleNavItems(
          isTermuxServer(activeServer, activeInventory)
        );
        const target = navItems[digitIndex];
        if (target) {
          event.preventDefault();
          setActivePage(target.id);
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, []);
}
