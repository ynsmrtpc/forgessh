import type { HTMLAttributes } from "react";

export type LedVariant = "ok" | "warn" | "err" | "accent";

export interface LedProps extends HTMLAttributes<HTMLSpanElement> {
  variant?: LedVariant;
}

const VARIANT_CLASSES: Record<LedVariant, string> = {
  ok: "bg-status-ok",
  warn: "bg-status-warn",
  err: "bg-status-err",
  accent: "bg-accent",
};

export function Led({ variant = "ok", className = "", ...props }: LedProps) {
  return (
    <span
      className={`inline-block h-[6px] w-[6px] shrink-0 rounded-[1px] ${VARIANT_CLASSES[variant]} ${className}`.trim()}
      {...props}
    />
  );
}
