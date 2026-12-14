import type { HTMLAttributes, ReactNode } from "react";

export interface PanelProps extends HTMLAttributes<HTMLDivElement> {}

export function Panel({ className = "", children, ...props }: PanelProps) {
  return (
    <div
      className={`rounded-[2px] border border-hairline bg-card ${className}`.trim()}
      {...props}
    >
      {children}
    </div>
  );
}

export interface PanelHeaderProps
  extends Omit<HTMLAttributes<HTMLDivElement>, "title"> {
  title?: ReactNode;
  right?: ReactNode;
}

export function PanelHeader({
  title,
  right,
  className = "",
  children,
  ...props
}: PanelHeaderProps) {
  return (
    <div
      className={`flex items-center justify-between gap-[10px] border-b border-hairline bg-surface px-[14px] py-[11px] ${className}`.trim()}
      {...props}
    >
      <div className="flex min-w-0 items-center gap-2">
        {title !== undefined && (
          <span className="font-display text-[11.5px] font-bold uppercase tracking-[0.08em] text-ink">
            {title}
          </span>
        )}
        {children}
      </div>
      {right !== undefined && (
        <div className="flex shrink-0 items-center gap-2">{right}</div>
      )}
    </div>
  );
}

export interface PanelBodyProps extends HTMLAttributes<HTMLDivElement> {}

export function PanelBody({
  className = "",
  children,
  ...props
}: PanelBodyProps) {
  return (
    <div className={`p-[14px] ${className}`.trim()} {...props}>
      {children}
    </div>
  );
}
