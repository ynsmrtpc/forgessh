import type { ReactNode, SVGProps } from "react";

export interface IconProps extends SVGProps<SVGSVGElement> {
  size?: number | string;
}

function TechnicalIcon({
  size = 15,
  className = "",
  children,
  ...props
}: IconProps & { children: ReactNode }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="square"
      strokeLinejoin="miter"
      aria-hidden="true"
      className={`shrink-0 ${className}`.trim()}
      {...props}
    >
      {children}
    </svg>
  );
}

export function ServerIcon(props: IconProps) {
  return (
    <TechnicalIcon {...props}>
      <rect x="2" y="2.5" width="12" height="4.5" />
      <rect x="2" y="9" width="12" height="4.5" />
      <path d="M4.5 4.75H5.5M4.5 11.25H5.5M10.5 4.75H11.5M10.5 11.25H11.5" />
    </TechnicalIcon>
  );
}

export function PackageIcon(props: IconProps) {
  return (
    <TechnicalIcon {...props}>
      <path d="M8 1.75L13.5 4.75V11.25L8 14.25L2.5 11.25V4.75L8 1.75Z" />
      <path d="M2.5 4.75L8 7.75L13.5 4.75M8 7.75V14.25" />
    </TechnicalIcon>
  );
}

export function LayersIcon(props: IconProps) {
  return (
    <TechnicalIcon {...props}>
      <path d="M8 2L14 5.25L8 8.5L2 5.25L8 2Z" />
      <path d="M2 8.25L8 11.5L14 8.25" />
      <path d="M2 11.25L8 14.5L14 11.25" />
    </TechnicalIcon>
  );
}

export function QueueIcon(props: IconProps) {
  return (
    <TechnicalIcon {...props}>
      <path d="M2.5 3.5H13.5M2.5 8H10.5M2.5 12.5H8" />
      <path d="M11.5 10.5L13.5 12.5L11.5 14.5" />
    </TechnicalIcon>
  );
}

export function TerminalIcon(props: IconProps) {
  return (
    <TechnicalIcon {...props}>
      <rect x="1.75" y="2.5" width="12.5" height="11" />
      <path d="M4.5 6L6.75 8L4.5 10M8.25 10H11.5" />
    </TechnicalIcon>
  );
}

export function ShieldIcon(props: IconProps) {
  return (
    <TechnicalIcon {...props}>
      <path d="M8 1.75L13 3.75V7.75C13 11 10.8 13.2 8 14.25C5.2 13.2 3 11 3 7.75V3.75L8 1.75Z" />
      <path d="M5.75 8L7.25 9.5L10.25 6.5" />
    </TechnicalIcon>
  );
}

export function LockIcon(props: IconProps) {
  return (
    <TechnicalIcon {...props}>
      <rect x="3" y="7" width="10" height="7" />
      <path d="M5.25 7V4.75C5.25 3.23 6.48 2 8 2C9.52 2 10.75 3.23 10.75 4.75V7" />
      <path d="M8 9.75V11.5" />
    </TechnicalIcon>
  );
}

export function ChevronDownIcon(props: IconProps) {
  return (
    <TechnicalIcon {...props}>
      <path d="M3.5 6L8 10.5L12.5 6" />
    </TechnicalIcon>
  );
}

export function ArrowUpRightIcon(props: IconProps) {
  return (
    <TechnicalIcon {...props}>
      <path d="M4.5 11.5L11.5 4.5M6 4.5H11.5V10" />
    </TechnicalIcon>
  );
}

export function ArrowRightIcon(props: IconProps) {
  return (
    <TechnicalIcon {...props}>
      <path d="M3 8H13M9 4L13 8L9 12" />
    </TechnicalIcon>
  );
}

export function CheckIcon(props: IconProps) {
  return (
    <TechnicalIcon {...props}>
      <path d="M3 8.25L6.5 11.75L13 4.5" />
    </TechnicalIcon>
  );
}

export function AlertIcon(props: IconProps) {
  return (
    <TechnicalIcon {...props}>
      <path d="M8 2L14.25 13.25H1.75L8 2Z" />
      <path d="M8 6.25V9.25M8 11.25V11.35" />
    </TechnicalIcon>
  );
}

export function PlusIcon(props: IconProps) {
  return (
    <TechnicalIcon {...props}>
      <path d="M8 3V13M3 8H13" />
    </TechnicalIcon>
  );
}

export function RefreshIcon(props: IconProps) {
  return (
    <TechnicalIcon {...props}>
      <path d="M13 4.5V7.5H10" />
      <path d="M12.5 7.5A4.75 4.75 0 1 0 11.75 11" />
    </TechnicalIcon>
  );
}

export function SettingsIcon(props: IconProps) {
  return (
    <TechnicalIcon {...props}>
      <circle cx="8" cy="8" r="2.25" />
      <path d="M8 2V3.5M8 12.5V14M2 8H3.5M12.5 8H14M3.75 3.75L4.85 4.85M11.15 11.15L12.25 12.25M12.25 3.75L11.15 4.85M4.85 11.15L3.75 12.25" />
    </TechnicalIcon>
  );
}

export function DownloadIcon(props: IconProps) {
  return (
    <TechnicalIcon {...props}>
      <path d="M8 2.25V10.5M4.75 7.5L8 10.75L11.25 7.5" />
      <path d="M2.5 13.25H13.5" />
    </TechnicalIcon>
  );
}

export function SmartphoneIcon(props: IconProps) {
  return (
    <TechnicalIcon {...props}>
      <rect x="4" y="1.75" width="8" height="12.5" />
      <path d="M6.5 3.75H9.5M7.5 12H8.5" />
    </TechnicalIcon>
  );
}

export function BatteryIcon(props: IconProps) {
  return (
    <TechnicalIcon {...props}>
      <rect x="1.75" y="4.25" width="11" height="7.5" />
      <path d="M12.75 6.5H14.25V9.5H12.75" />
      <path d="M4.25 6.75V9.25M6.75 6.75V9.25" />
    </TechnicalIcon>
  );
}

export function WifiIcon(props: IconProps) {
  return (
    <TechnicalIcon {...props}>
      <path d="M1.75 5.5A10 10 0 0 1 14.25 5.5" />
      <path d="M4 8.25A6.5 6.5 0 0 1 12 8.25" />
      <path d="M6.25 11A3 3 0 0 1 9.75 11" />
      <path d="M8 13.15V13.25" />
    </TechnicalIcon>
  );
}

export function GlobeIcon(props: IconProps) {
  return (
    <TechnicalIcon {...props}>
      <circle cx="8" cy="8" r="6" />
      <path d="M2 8H14" />
      <path d="M8 2C9.8 3.9 10.6 5.9 10.6 8C10.6 10.1 9.8 12.1 8 14" />
      <path d="M8 2C6.2 3.9 5.4 5.9 5.4 8C5.4 10.1 6.2 12.1 8 14" />
    </TechnicalIcon>
  );
}

export function DatabaseIcon(props: IconProps) {
  return (
    <TechnicalIcon {...props}>
      <ellipse cx="8" cy="3.75" rx="5.25" ry="1.75" />
      <path d="M2.75 3.75V12.25C2.75 13.22 5.1 14 8 14C10.9 14 13.25 13.22 13.25 12.25V3.75" />
      <path d="M2.75 8C2.75 8.97 5.1 9.75 8 9.75C10.9 9.75 13.25 8.97 13.25 8" />
    </TechnicalIcon>
  );
}

export function CopyIcon(props: IconProps) {
  return (
    <TechnicalIcon {...props}>
      <rect x="5.25" y="5.25" width="8" height="8" />
      <path d="M10.75 5.25V2.75H2.75V10.75H5.25" />
    </TechnicalIcon>
  );
}

export function FolderIcon(props: IconProps) {
  return (
    <TechnicalIcon {...props}>
      <path d="M2 3.5H6.5L8 5.25H14V12.75H2V3.5Z" />
    </TechnicalIcon>
  );
}

export function FileIcon(props: IconProps) {
  return (
    <TechnicalIcon {...props}>
      <path d="M3.5 2H9.5L12.5 5V14H3.5V2Z" />
      <path d="M9.5 2V5H12.5" />
    </TechnicalIcon>
  );
}
