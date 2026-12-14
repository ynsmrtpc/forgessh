import { useEffect } from "react";
import type { PageId } from "../lib/types";
import { useAppStore } from "../store/useAppStore";

const PAGE_SHORTCUTS: Record<string, PageId> = {
  "1": "overview",
  "2": "catalog",
  "3": "profiles",
  "4": "queue",
  "5": "terminal",
  "6": "vault",
  "7": "docker",
  "8": "cron",
  "9": "systemd",
  "0": "files",
};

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
 * Global klavye kısayollarını (Q, T, 1..6) dinler.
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

      const { setActivePage, toggleTheme } = useAppStore.getState();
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

      const targetPage = PAGE_SHORTCUTS[key];
      if (targetPage) {
        event.preventDefault();
        setActivePage(targetPage);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, []);
}
