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
  default: "border-hairline bg-surface text-ink-secondary",
  ok: "border-status-ok bg-status-ok-soft text-status-ok",
  warn: "border-status-warn bg-status-warn-soft text-status-warn",
  err: "border-status-err bg-status-err-soft text-status-err",
  accent: "border-accent bg-accent-soft text-accent",
  protected: "hatch-protected border-hairline bg-surface text-ink-secondary",
};

export function Tag({
  variant = "default",
  className = "",
  children,
  ...props
}: TagProps) {
  return (
    <span
      className={`inline-flex items-center gap-[5px] rounded-[2px] border px-[7px] py-[2px] font-mono text-[10.5px] font-semibold leading-[1.35] whitespace-nowrap ${VARIANT_CLASSES[variant]} ${className}`.trim()}
      {...props}
    >
      {children}
    </span>
  );
}
