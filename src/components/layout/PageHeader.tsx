import type { ReactNode } from "react";
import { useI18n } from "../../lib/i18n";
import { getVisibleNavItems, isTermuxServer } from "../../lib/platform";
import type { PageId } from "../../lib/types";
import { useAppStore } from "../../store/useAppStore";

export interface PageHeaderProps {
  pageId: PageId;
  /** Başlığın altındaki tek satırlık sakin bağlam bilgisi. */
  meta?: ReactNode;
  /** Sağ tarafa yerleşen sayfa eylemleri. */
  children?: ReactNode;
}

/** Tüm sayfaların ortak başlığı: numara, ad, tek satır bağlam ve eylemler. */
export function PageHeader({ pageId, meta, children }: PageHeaderProps) {
  const servers = useAppStore((s) => s.servers);
  const activeServerId = useAppStore((s) => s.activeServerId);
  const inventories = useAppStore((s) => s.inventories);
  const { nav } = useI18n();

  const server = servers.find((s) => s.id === activeServerId) ?? servers[0];
  const isTermux = isTermuxServer(
    server,
    server ? inventories[server.id] : undefined
  );
  const index = getVisibleNavItems(isTermux).find(
    (item) => item.id === pageId
  )?.index;

  return (
    <div className="flex min-h-[40px] flex-wrap items-center justify-between gap-x-6 gap-y-3">
      <div className="min-w-0">
        <h1 className="flex items-baseline gap-2.5 font-display text-[20px] font-bold leading-tight tracking-[-0.01em] text-ink">
          {index && (
            <span className="tabular-mono text-[13px] font-medium tracking-normal text-ink-muted">
              {index}
            </span>
          )}
          <span>{nav(pageId, isTermux).label}</span>
        </h1>
        {meta && (
          <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-[12.5px] text-ink-secondary">
            {meta}
          </div>
        )}
      </div>
      {children && (
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {children}
        </div>
      )}
    </div>
  );
}
