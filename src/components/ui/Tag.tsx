import type { HTMLAttributes } from "react";

export type TagVariant =
  | "default"
  | "ok"
  | "warn"
  | "err"
  | "accent"
  | "protected";

export interface TagProps extends HTMLAttributes<HTMLSpanElement> {
  variant?: TagVariant;
}

const VARIANT_CLASSES: Record<TagVariant, string> = {
  default: "bg-hover text-ink-secondary",
  ok: "bg-status-ok-soft text-status-ok",
  warn: "bg-status-warn-soft text-status-warn",
  err: "bg-status-err-soft text-status-err",
  accent: "bg-accent-soft text-accent",
  protected: "bg-hover text-ink-secondary",
};

export function Tag({
  variant = "default",
  className = "",
  children,
  ...props
}: TagProps) {
  return (
    <span
      className={`inline-flex items-center gap-[5px] rounded-[2px] px-[6px] py-[2px] font-sans text-[11.5px] font-medium leading-[1.35] whitespace-nowrap ${VARIANT_CLASSES[variant]} ${className}`.trim()}
      {...props}
    >
      {children}
    </span>
  );
}
