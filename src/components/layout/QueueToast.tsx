import { useI18n } from "../../lib/i18n";
import { useAppStore } from "../../store/useAppStore";
import { Led } from "../ui";

export function QueueToast() {
  const toast = useAppStore((s) => s.toast);
  const dismissToast = useAppStore((s) => s.dismissToast);
  const setActivePage = useAppStore((s) => s.setActivePage);
  const { t } = useI18n();

  if (!toast.visible) {
    return null;
  }

  const handleGoToQueue = () => {
    setActivePage("queue");
    dismissToast();
  };

  const displayMessage = toast.itemName
    ? `${toast.itemName} ${t("toast.addedSuffix")}`
    : toast.message;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-[18px] right-[18px] z-50 flex max-w-[440px] min-w-[290px] items-center justify-between gap-[14px] rounded-[2px] border border-hard border-l-4 border-l-accent bg-ink px-[14px] py-[10px] text-[12.5px] text-card"
    >
      <div className="flex min-w-0 items-center gap-2">
        <Led variant="accent" />
        <div className="flex min-w-0 flex-col">
          <span className="font-display text-[9.5px] font-bold uppercase tracking-[0.09em] text-accent">
            {t("toast.queueUpdated")}
          </span>
          <span className="truncate font-sans font-medium">{displayMessage}</span>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-2">
        <button
          type="button"
          onClick={handleGoToQueue}
          className="cursor-pointer whitespace-nowrap rounded-[2px] border-0 bg-accent px-[9px] py-[4px] font-mono text-[11px] font-semibold text-accent-ink transition-colors duration-100 hover:bg-accent-hover"
        >
          {t("toast.goToQueue")}
        </button>
        <button
          type="button"
          onClick={dismissToast}
          aria-label={t("toast.dismissAria")}
          className="cursor-pointer rounded-[2px] border border-hairline/30 bg-transparent px-[6px] py-[3px] font-mono text-[10px] font-semibold text-card opacity-75 transition-opacity hover:opacity-100"
        >
          ×
        </button>
      </div>
    </div>
  );
}
