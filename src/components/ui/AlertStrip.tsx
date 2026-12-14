import type { HTMLAttributes, ReactNode } from "react";

export type AlertStripVariant = "protected" | "conflict" | "warn";

export interface AlertStripProps extends HTMLAttributes<HTMLDivElement> {
  variant?: AlertStripVariant;
  right?: ReactNode;
}

const VARIANT_CLASSES: Record<AlertStripVariant, string> = {
  protected:
    "bg-surface hatch-protected border-hairline border-l-[3px] border-l-status-ok",
  conflict:
    "bg-card hatch-conflict border-status-err border-l-[3px] border-l-status-err",
  warn: "bg-card hatch-warn border-status-warn border-l-[3px] border-l-status-warn",
};

export function AlertStrip({
  variant = "protected",
  right,
  className = "",
  children,
  ...props
}: AlertStripProps) {
  return (
    <div
      className={`flex flex-wrap items-center justify-between gap-3 rounded-[2px] border px-[14px] py-[11px] ${VARIANT_CLASSES[variant]} ${className}`.trim()}
      {...props}
    >
      <div className="flex min-w-0 flex-1 items-center gap-2.5">{children}</div>
      {right !== undefined && (
        <div className="flex shrink-0 items-center gap-2">{right}</div>
      )}
    </div>
  );
}
