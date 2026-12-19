import { useEffect, useState } from "react";
import {
  AlertIcon,
  AlertStrip,
  Button,
  CheckIcon,
  CopyIcon,
  DownloadIcon,
  Led,
  Panel,
  PanelBody,
  PanelHeader,
  RefreshIcon,
  SettingsIcon,
  Tag,
} from "../components/ui";
import { useI18n } from "../lib/i18n";
import { ipcOpenReleaseUrl, isTauriRuntime } from "../lib/ipc";
import { getVisibleNavItems, isTermuxServer } from "../lib/platform";
import { useAppStore } from "../store/useAppStore";

function formatBytes(bytes?: number | null): string {
  if (bytes === undefined || bytes === null || !Number.isFinite(bytes)) {
    return "—";
  }
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatPublishedDate(iso: string | null | undefined, locale: "tr" | "en"): string {
  if (!iso) return "—";
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return parsed.toLocaleDateString(locale === "tr" ? "tr-TR" : "en-US", {
    year: "numeric",
    month: "short",
    day: "2-digit",
  });
}

export function SettingsPage() {
  const theme = useAppStore((s) => s.theme);
  const setTheme = useAppStore((s) => s.setTheme);
  const appVersion = useAppStore((s) => s.appVersion);
  const updateCheck = useAppStore((s) => s.updateCheck);
  const checkingUpdate = useAppStore((s) => s.checkingUpdate);
  const updateError = useAppStore((s) => s.updateError);
  const updateProgress = useAppStore((s) => s.updateProgress);
  const installingUpdate = useAppStore((s) => s.installingUpdate);
  const updateNotice = useAppStore((s) => s.updateNotice);
  const checkForUpdates = useAppStore((s) => s.checkForUpdates);
  const installAppUpdate = useAppStore((s) => s.installAppUpdate);
  const servers = useAppStore((s) => s.servers);
  const activeServerId = useAppStore((s) => s.activeServerId);
  const inventories = useAppStore((s) => s.inventories);

  const activeServer =
    servers.find((srv) => srv.id === activeServerId) ?? servers[0];
  const activeInventory = activeServer ? inventories[activeServer.id] : undefined;
  const isTermux = isTermuxServer(activeServer, activeInventory);
  const settingsIndex =
    getVisibleNavItems(isTermux).find((item) => item.id === "settings")?.index ?? "12";

  const { locale, setLocale, t } = useI18n();
  const isDesktop = isTauriRuntime();
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [copiedMacCmd, setCopiedMacCmd] = useState(false);
  const [openUrlError, setOpenUrlError] = useState<string | null>(null);
  const isMacBuild = Boolean(
    updateCheck?.platform?.toLowerCase().startsWith("macos")
  );
  const macGatekeeperCmd = "xattr -cr /Applications/ForgeSSH.app";

  const handleCopyText = async (
    value: string,
    kind: "url" | "mac"
  ): Promise<void> => {
    try {
      await navigator.clipboard.writeText(value);
      if (kind === "url") {
        setCopiedUrl(true);
        setTimeout(() => setCopiedUrl(false), 1800);
      } else {
        setCopiedMacCmd(true);
        setTimeout(() => setCopiedMacCmd(false), 1800);
      }
    } catch {
      // Clipboard API may be unavailable in restricted webviews.
    }
  };

  const handleOpenReleaseUrl = async (url: string): Promise<void> => {
    setOpenUrlError(null);
    try {
      await ipcOpenReleaseUrl(url);
    } catch (err) {
      setOpenUrlError(err instanceof Error ? err.message : String(err));
    }
  };

  useEffect(() => {
    if (isDesktop && !updateCheck && !checkingUpdate && !updateError) {
      void checkForUpdates();
    }
  }, [isDesktop, updateCheck, checkingUpdate, updateError, checkForUpdates]);

  const updateBadgeVariant: "accent" | "ok" | "default" = updateCheck
    ? updateCheck.updateAvailable
      ? "accent"
      : "ok"
    : "default";

  const updateBadgeLabel = updateCheck
    ? updateCheck.updateAvailable
      ? t("settings.updateStatusAvailable")
      : t("settings.updateStatusUpToDate")
    : t("settings.updateStatusUnchecked");

  const progressPct =
    updateProgress?.percent !== undefined && updateProgress?.percent !== null
      ? Math.max(0, Math.min(100, updateProgress.percent))
      : updateProgress?.stage === "installing" ||
          updateProgress?.stage === "restarting" ||
          updateProgress?.stage === "done"
        ? 100
        : 0;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-hairline pb-3">
        <div>
          <div className="font-mono text-[10.5px] uppercase tracking-[0.1em] text-ink-muted">
            {settingsIndex} / {t("settings.eyebrow")}
          </div>
          <h1 className="mt-0.5 font-display text-[20px] font-bold tracking-[-0.01em] text-ink">
            {t("settings.title")}
          </h1>
        </div>
        <div className="flex items-center gap-2">
          <Tag variant="default">
            <span className="tabular-mono">v{appVersion}</span>
          </Tag>
          <Tag variant={updateBadgeVariant}>
            <Led variant={updateCheck?.updateAvailable ? "accent" : updateCheck ? "ok" : "warn"} />
            <span>{updateBadgeLabel}</span>
          </Tag>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        {/* SOL SÜTUN: DİL, TEMA & UYGULAMA BİLGİSİ */}
        <div className="flex flex-col gap-4 xl:col-span-5">
          <Panel>
            <PanelHeader
              title={t("settings.langTitle")}
              right={<Tag variant="default">{locale.toUpperCase()}</Tag>}
            />
            <PanelBody className="flex flex-col gap-3">
              <p className="text-[12.5px] leading-relaxed text-ink-secondary">
                {t("settings.langDesc")}
              </p>

              <div className="grid grid-cols-1 gap-2">
                <button
                  type="button"
                  onClick={() => setLocale("tr")}
                  aria-pressed={locale === "tr"}
                  className={`flex cursor-pointer items-center justify-between gap-3 rounded-[2px] border px-3 py-2.5 text-left transition-colors duration-100 ${
                    locale === "tr"
                      ? "border-hard bg-hover"
                      : "border-hairline bg-surface hover:border-hard"
                  }`}
                >
                  <div className="min-w-0">
                    <div className="font-display text-[13px] font-bold text-ink">
                      {t("settings.langTrTitle")}
                    </div>
                    <div className="text-[11.5px] text-ink-secondary">
                      {t("settings.langTrDesc")}
                    </div>
                  </div>
                  {locale === "tr" && (
                    <Tag variant="accent">{t("settings.activeBadge")}</Tag>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => setLocale("en")}
                  aria-pressed={locale === "en"}
                  className={`flex cursor-pointer items-center justify-between gap-3 rounded-[2px] border px-3 py-2.5 text-left transition-colors duration-100 ${
                    locale === "en"
                      ? "border-hard bg-hover"
                      : "border-hairline bg-surface hover:border-hard"
                  }`}
                >
                  <div className="min-w-0">
                    <div className="font-display text-[13px] font-bold text-ink">
                      {t("settings.langEnTitle")}
                    </div>
                    <div className="text-[11.5px] text-ink-secondary">
                      {t("settings.langEnDesc")}
                    </div>
                  </div>
                  {locale === "en" && (
                    <Tag variant="accent">{t("settings.activeBadge")}</Tag>
                  )}
                </button>
              </div>
            </PanelBody>
          </Panel>

          <Panel>
            <PanelHeader
              title={t("settings.themeTitle")}
              right={<Tag variant="default">[T]</Tag>}
            />
            <PanelBody className="flex flex-col gap-3">
              <p className="text-[12.5px] leading-relaxed text-ink-secondary">
                {t("settings.themeDesc")}
              </p>

              <div className="grid grid-cols-1 gap-2">
                <button
                  type="button"
                  onClick={() => setTheme("atolye")}
                  aria-pressed={theme === "atolye"}
                  className={`flex cursor-pointer items-center justify-between gap-3 rounded-[2px] border px-3 py-2.5 text-left transition-colors duration-100 ${
                    theme === "atolye"
                      ? "border-hard bg-hover"
                      : "border-hairline bg-surface hover:border-hard"
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span
                      aria-hidden="true"
                      className="flex h-6 w-6 shrink-0 items-center justify-center rounded-[2px] border border-[#D6D2C7] bg-[#F4F2EC]"
                    >
                      <span className="h-2.5 w-2.5 rounded-[1px] bg-[#181816]" />
                    </span>
                    <div className="min-w-0">
                      <div className="font-display text-[13px] font-bold text-ink">
                        {t("settings.themeWorkshopTitle")}
                      </div>
                      <div className="font-mono text-[11px] text-ink-secondary">
                        {t("settings.themeWorkshopDesc")}
                      </div>
                    </div>
                  </div>
                  {theme === "atolye" && (
                    <Tag variant="accent">{t("settings.activeBadge")}</Tag>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => setTheme("karbon")}
                  aria-pressed={theme === "karbon"}
                  className={`flex cursor-pointer items-center justify-between gap-3 rounded-[2px] border px-3 py-2.5 text-left transition-colors duration-100 ${
                    theme === "karbon"
                      ? "border-hard bg-hover"
                      : "border-hairline bg-surface hover:border-hard"
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span
                      aria-hidden="true"
                      className="flex h-6 w-6 shrink-0 items-center justify-center rounded-[2px] border border-[#2E2E2B] bg-[#141413]"
                    >
                      <span className="h-2.5 w-2.5 rounded-[1px] bg-[#ECEAE2]" />
                    </span>
                    <div className="min-w-0">
                      <div className="font-display text-[13px] font-bold text-ink">
                        {t("settings.themeCarbonTitle")}
                      </div>
                      <div className="font-mono text-[11px] text-ink-secondary">
                        {t("settings.themeCarbonDesc")}
                      </div>
                    </div>
                  </div>
                  {theme === "karbon" && (
                    <Tag variant="accent">{t("settings.activeBadge")}</Tag>
                  )}
                </button>
              </div>
            </PanelBody>
          </Panel>

          <Panel>
            <PanelHeader
              title={
                <span className="inline-flex items-center gap-2">
                  <SettingsIcon size={14} className="text-ink-secondary" />
                  <span>{t("settings.infoTitle")}</span>
                </span>
              }
            />
            <PanelBody className="flex flex-col gap-2 font-mono text-[11.5px]">
              <div className="flex items-center justify-between gap-2 border-b border-hairline pb-1.5">
                <span className="text-ink-muted">{t("settings.infoVersion")}</span>
                <span className="tabular-mono font-semibold text-ink">
                  v{appVersion}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2 border-b border-hairline pb-1.5">
                <span className="text-ink-muted">{t("settings.infoRepo")}</span>
                <span className="text-ink">ynsmrtpc/forgessh</span>
              </div>
              <div className="flex items-center justify-between gap-2 border-b border-hairline pb-1.5">
                <span className="text-ink-muted">{t("settings.infoPlatform")}</span>
                <span className="text-ink">
                  {updateCheck?.platform ?? (isDesktop ? "desktop" : "web-preview")}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-ink-muted">{t("settings.infoHotkeys")}</span>
                <span className="text-right text-ink-secondary">
                  {t("settings.infoHotkeysValue")}
                </span>
              </div>
            </PanelBody>
          </Panel>
        </div>

        {/* SAĞ SÜTUN: GITHUB RELEASES GÜNCELLEME MOTORU */}
        <div className="flex flex-col gap-4 xl:col-span-7">
          <Panel>
            <PanelHeader
              title={
                <span className="inline-flex items-center gap-2">
                  <DownloadIcon size={14} className="text-accent" />
                  <span>{t("settings.updateTitle")}</span>
                </span>
              }
              right={<Tag variant={updateBadgeVariant}>{updateBadgeLabel}</Tag>}
            />
            <PanelBody className="flex flex-col gap-4">
              {!isDesktop && (
                <AlertStrip variant="warn">
                  <AlertIcon size={15} className="shrink-0 text-status-warn" />
                  <span className="text-[12.5px] text-ink">
                    {t("settings.updateDesktopOnly")}
                  </span>
                </AlertStrip>
              )}

              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                <div className="rounded-[2px] border border-hairline bg-surface px-3 py-2.5">
                  <div className="font-mono text-[10px] uppercase tracking-[0.08em] text-ink-muted">
                    {t("settings.updateCurrent")}
                  </div>
                  <div className="mt-1 font-mono text-[16px] font-bold tabular-nums text-ink">
                    v{updateCheck?.currentVersion ?? appVersion}
                  </div>
                </div>

                <div className="rounded-[2px] border border-hairline bg-surface px-3 py-2.5">
                  <div className="font-mono text-[10px] uppercase tracking-[0.08em] text-ink-muted">
                    {t("settings.updateLatest")}
                  </div>
                  <div
                    className={`mt-1 font-mono text-[16px] font-bold tabular-nums ${
                      updateCheck?.updateAvailable ? "text-accent" : "text-ink"
                    }`}
                  >
                    {updateCheck ? `v${updateCheck.latestVersion}` : "—"}
                  </div>
                </div>

                <div className="rounded-[2px] border border-hairline bg-surface px-3 py-2.5">
                  <div className="font-mono text-[10px] uppercase tracking-[0.08em] text-ink-muted">
                    {t("settings.updatePublished")}
                  </div>
                  <div className="mt-1 font-mono text-[12px] font-semibold tabular-nums text-ink">
                    {formatPublishedDate(updateCheck?.publishedAt, locale)}
                  </div>
                </div>

                <div className="rounded-[2px] border border-hairline bg-surface px-3 py-2.5">
                  <div className="font-mono text-[10px] uppercase tracking-[0.08em] text-ink-muted">
                    {t("settings.updateAsset")}
                  </div>
                  <div
                    className="mt-1 truncate font-mono text-[11.5px] font-semibold text-ink"
                    title={updateCheck?.assetName ?? undefined}
                  >
                    {updateCheck?.assetName
                      ? formatBytes(updateCheck.assetSizeBytes)
                      : "—"}
                  </div>
                </div>
              </div>

              {updateCheck?.assetName && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-[2px] border border-hairline bg-surface px-3 py-2 font-mono text-[11.5px]">
                  <span className="truncate text-ink">
                    {updateCheck.assetName}
                  </span>
                  <span className="tabular-mono text-ink-muted">
                    {formatBytes(updateCheck.assetSizeBytes)}
                  </span>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2">
                <Button
                  size="sm"
                  disabled={!isDesktop || checkingUpdate || installingUpdate}
                  onClick={() => void checkForUpdates()}
                >
                  <RefreshIcon
                    size={13}
                    className={checkingUpdate ? "animate-spin" : ""}
                  />
                  <span>
                    {checkingUpdate
                      ? t("settings.updateCheckingBtn")
                      : t("settings.updateCheckBtn")}
                  </span>
                </Button>

                {updateCheck?.updateAvailable &&
                  updateCheck.assetDownloadUrl &&
                  updateCheck.assetName && (
                    <Button
                      variant="primary"
                      size="sm"
                      disabled={!isDesktop || installingUpdate || checkingUpdate}
                      onClick={() => void installAppUpdate()}
                    >
                      <DownloadIcon size={13} />
                      <span>
                        {installingUpdate
                          ? t("settings.updateInstallingBtn")
                          : updateCheck.canAutoInstall
                            ? t("settings.updateInstallBtn")
                            : t("settings.updateOpenInstallBtn")}
                      </span>
                    </Button>
                  )}
              </div>

              {updateError && (
                <AlertStrip
                  variant="conflict"
                  right={
                    <Button
                      size="sm"
                      disabled={!isDesktop || checkingUpdate || installingUpdate}
                      onClick={() => void checkForUpdates()}
                    >
                      {t("settings.updateRetryBtn")}
                    </Button>
                  }
                >
                  <AlertIcon size={15} className="shrink-0 text-status-err" />
                  <span className="font-mono text-[12px] text-ink">
                    {updateError}
                  </span>
                </AlertStrip>
              )}

              {updateNotice && !updateError && (
                <AlertStrip variant="protected">
                  <CheckIcon size={15} className="shrink-0 text-status-ok" />
                  <span className="text-[12.5px] text-ink">{updateNotice}</span>
                </AlertStrip>
              )}

              {(installingUpdate || updateProgress) && (
                <div className="flex flex-col gap-2 rounded-[2px] border border-hairline bg-surface p-3">
                  <div className="flex items-center justify-between gap-2 font-mono text-[11px]">
                    <span className="uppercase tracking-[0.06em] text-ink-muted">
                      {t("settings.updateProgressLabel")}
                    </span>
                    <span className="tabular-mono font-semibold text-ink">
                      {formatBytes(updateProgress?.downloadedBytes)}
                      {updateProgress?.totalBytes
                        ? ` / ${formatBytes(updateProgress.totalBytes)}`
                        : ""}
                      {updateProgress?.percent !== undefined &&
                      updateProgress?.percent !== null
                        ? ` (${updateProgress.percent}%)`
                        : ""}
                    </span>
                  </div>
                  <div className="h-[6px] w-full overflow-hidden rounded-[2px] border border-hairline bg-card">
                    <div
                      className="h-full bg-accent transition-[width] duration-150"
                      style={{ width: `${progressPct}%` }}
                    />
                  </div>
                  <div className="font-mono text-[11.5px] text-ink-secondary">
                    {updateProgress?.message}
                  </div>
                </div>
              )}

              {updateCheck && !updateError && !updateNotice && (
                <>
                  {!updateCheck.updateAvailable ? (
                    <AlertStrip variant="protected">
                      <CheckIcon size={15} className="shrink-0 text-status-ok" />
                      <span className="text-[12.5px] text-ink">
                        {t("settings.updateUpToDateMsg")}
                      </span>
                    </AlertStrip>
                  ) : updateCheck.assetDownloadUrl ? (
                    <AlertStrip variant="warn">
                      <DownloadIcon size={15} className="shrink-0 text-status-warn" />
                      <span className="text-[12.5px] text-ink">
                        {t("settings.updateAvailableMsg")}
                      </span>
                    </AlertStrip>
                  ) : (
                    <AlertStrip variant="warn">
                      <AlertIcon size={15} className="shrink-0 text-status-warn" />
                      <span className="text-[12.5px] text-ink">
                        {t("settings.updateNoAssetMsg")}
                      </span>
                    </AlertStrip>
                  )}
                </>
              )}

              <div className="font-mono text-[11px] leading-relaxed text-ink-muted">
                {t("settings.updateSecurityNote")}
              </div>

              {isMacBuild && (
                <div className="flex flex-col gap-1.5 rounded-[2px] border border-hairline bg-surface px-3 py-2">
                  <div className="text-[11.5px] text-ink-secondary">
                    {t("settings.updateMacGatekeeper")}
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <code className="font-mono text-[11.5px] text-ink">
                      {macGatekeeperCmd}
                    </code>
                    <Button
                      size="sm"
                      onClick={() => void handleCopyText(macGatekeeperCmd, "mac")}
                    >
                      {copiedMacCmd ? (
                        <CheckIcon size={12} />
                      ) : (
                        <CopyIcon size={12} />
                      )}
                      <span>
                        {copiedMacCmd
                          ? t("settings.updateCopied")
                          : t("common.copy")}
                      </span>
                    </Button>
                  </div>
                </div>
              )}

              <div className="flex flex-col gap-2 border-t border-hairline pt-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono text-[10.5px] uppercase tracking-[0.08em] text-ink-muted">
                    {t("settings.updateNotesTitle")}
                    {updateCheck?.releaseName ? ` · ${updateCheck.releaseName}` : ""}
                  </span>
                  {updateCheck?.releaseUrl && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Button
                        size="sm"
                        onClick={() =>
                          void handleCopyText(updateCheck.releaseUrl, "url")
                        }
                      >
                        {copiedUrl ? (
                          <CheckIcon size={12} />
                        ) : (
                          <CopyIcon size={12} />
                        )}
                        <span>
                          {copiedUrl
                            ? t("settings.updateCopied")
                            : t("settings.updateCopyUrl")}
                        </span>
                      </Button>
                      <Button
                        size="sm"
                        onClick={() =>
                          void handleOpenReleaseUrl(updateCheck.releaseUrl)
                        }
                      >
                        <span>{t("settings.updateOpenUrl")} ↗</span>
                      </Button>
                    </div>
                  )}
                </div>
                {openUrlError && (
                  <div className="font-mono text-[11px] text-status-err">
                    {openUrlError}
                  </div>
                )}
                <pre className="max-h-[260px] overflow-y-auto whitespace-pre-wrap break-words rounded-[2px] border border-hairline bg-surface p-3 font-mono text-[11.5px] leading-[1.6] text-ink-secondary">
                  {updateCheck?.releaseNotes?.trim()
                    ? updateCheck.releaseNotes
                    : t("settings.updateNoNotes")}
                </pre>
              </div>
            </PanelBody>
          </Panel>
        </div>
      </div>
    </div>
  );
}
