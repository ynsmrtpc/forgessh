import type { ButtonHTMLAttributes } from "react";

export type ButtonVariant = "default" | "primary" | "hard" | "quiet";
export type ButtonSize = "sm" | "md";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  fullWidth?: boolean;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  default:
    "border-hairline bg-card text-ink enabled:hover:border-hard enabled:hover:bg-hover",
  primary:
    "border-accent bg-accent text-accent-ink enabled:hover:border-accent-hover enabled:hover:bg-accent-hover",
  quiet:
    "border-transparent bg-transparent text-ink-secondary enabled:hover:border-hairline enabled:hover:bg-card enabled:hover:text-ink",
  hard: "border-ink bg-ink text-card enabled:hover:opacity-90",
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: "px-[9px] py-[5px] text-[12px]",
  md: "px-3 py-[7px] text-[12.5px]",
};

export function Button({
  variant = "default",
  size = "md",
  fullWidth = false,
  type = "button",
  className = "",
  children,
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      className={`inline-flex items-center justify-center gap-[7px] rounded-[2px] border font-sans font-semibold leading-tight whitespace-nowrap cursor-pointer transition-[background-color,border-color,opacity,transform] duration-100 enabled:active:translate-y-[1px] disabled:opacity-[0.48] disabled:cursor-not-allowed ${
        VARIANT_CLASSES[variant]
      } ${SIZE_CLASSES[size]} ${fullWidth ? "w-full" : ""} ${className}`.trim()}
      {...props}
    >
      {children}
    </button>
  );
}
