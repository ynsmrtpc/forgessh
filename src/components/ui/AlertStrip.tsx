import type { HTMLAttributes, ReactNode } from "react";

export type AlertStripVariant = "protected" | "conflict" | "warn";

export interface AlertStripProps extends HTMLAttributes<HTMLDivElement> {
  variant?: AlertStripVariant;
  right?: ReactNode;
}

/** Tarama deseni metnin altında değil, yalnızca soldaki ince uyarı şeridindedir. */
const STRIPE_CLASSES: Record<AlertStripVariant, string> = {
  protected: "bg-status-ok",
  conflict: "bg-status-err hatch-stripe",
  warn: "bg-status-warn hatch-stripe",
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
      className={`relative flex flex-wrap items-center justify-between gap-3 overflow-hidden rounded-[2px] border border-hairline bg-card py-[10px] pl-[20px] pr-[14px] ${className}`.trim()}
      {...props}
    >
      <span
        aria-hidden="true"
        className={`absolute inset-y-0 left-0 ${
          variant === "protected" ? "w-[3px]" : "w-[8px]"
        } ${STRIPE_CLASSES[variant]}`}
      />
      <div className="flex min-w-0 flex-1 items-center gap-2.5">{children}</div>
      {right !== undefined && (
        <div className="flex shrink-0 items-center gap-2">{right}</div>
      )}
    </div>
  );
}
