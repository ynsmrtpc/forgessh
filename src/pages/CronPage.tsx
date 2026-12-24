import { PageHeader } from "../components/layout/PageHeader";
import { useCallback, useEffect, useMemo, useState } from "react";
import { CronJobRow, getCronJobTitle } from "../components/cron/CronJobRow";
import { ScheduleBreakdown } from "../components/cron/ScheduleBreakdown";
import {
  AlertIcon,
  AlertStrip,
  ArrowRightIcon,
  Button,
  CheckIcon,
  Led,
  LockIcon,
  Panel,
  PanelBody,
  PanelHeader,
  PlusIcon,
  RefreshIcon,
  ServerIcon,
  Tag,
} from "../components/ui";
import {
  ipcCronDelete,
  ipcCronList,
  ipcCronSave,
  ipcCronToggle,
} from "../lib/ipc";
import { explainCommand } from "../lib/cronCommand";
import {
  describeSchedule,
  formatRunTime,
  formatTimeUntil,
  formatUtcOffset,
  nextRuns,
} from "../lib/cronSchedule";
import { isTermuxServer } from "../lib/platform";
import type { CronJob, CronJobInput, CronOverview } from "../lib/types";
import { useAppStore } from "../store/useAppStore";
import { localeTag, tr } from "../lib/tr";

interface SchedulePreset {
  label: string;
  value: string;
}

const SCHEDULE_PRESETS: readonly SchedulePreset[] = [
  { get label() { return tr("Her 5 dk"); }, value: "*/5 * * * *" },
  { get label() { return tr("Saat başı"); }, value: "0 * * * *" },
  { get label() { return tr("Her gün 03:00"); }, value: "0 3 * * *" },
  { get label() { return tr("Hafta içi 09:00"); }, value: "0 9 * * 1-5" },
  { get label() { return tr("Her Pazar 04:00"); }, value: "0 4 * * 0" },
  { get label() { return tr("Ayın 1'i 05:00"); }, value: "0 5 1 * *" },
  { get label() { return tr("Sunucu açılışında"); }, value: "@reboot" },
];

type CronTab = "user" | "system";

function formatErrorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  if (typeof err === "string") return err;
  return tr("Cron işlemi sırasında beklenmeyen bir hata oluştu.");
}

export function CronPage() {
  const activeServerId = useAppStore((s) => s.activeServerId);
  const servers = useAppStore((s) => s.servers);
  const inventories = useAppStore((s) => s.inventories);
  const setActivePage = useAppStore((s) => s.setActivePage);
  const connectionEpoch = useAppStore((s) => s.connectionEpoch);

  const activeServer = useMemo(
    () => servers.find((srv) => srv.id === activeServerId) ?? null,
    [servers, activeServerId]
  );
  const activeInventory = activeServer ? inventories[activeServer.id] : undefined;
  const isTermux = isTermuxServer(activeServer, activeInventory);

  const [overview, setOverview] = useState<CronOverview | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<CronTab>("user");

  const [formOpen, setFormOpen] = useState(false);
  const [editingLineIndex, setEditingLineIndex] = useState<number | null>(null);
  const [schedule, setSchedule] = useState("0 3 * * *");
  const [command, setCommand] = useState("");
  const [comment, setComment] = useState("");
  const [enabled, setEnabled] = useState(true);
  const [saving, setSaving] = useState(false);

  const [busyLineIndex, setBusyLineIndex] = useState<number | null>(null);
  const [confirmDeleteLine, setConfirmDeleteLine] = useState<number | null>(null);

  // Sıradaki çalışma süreleri ekranda güncel kalsın.
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(timer);
  }, []);

  const loadCronOverview = useCallback(async (serverId: string) => {
    setLoading(true);
    setError(null);
    try {
      const data = await ipcCronList(serverId);
      setOverview(data);
      setNow(new Date());
    } catch (err) {
      setError(formatErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    setFormOpen(false);
    setEditingLineIndex(null);
    setConfirmDeleteLine(null);
    setError(null);
    if (!activeServerId) {
      setOverview(null);
      return;
    }
    void loadCronOverview(activeServerId);
  }, [activeServerId, connectionEpoch, loadCronOverview]);

  useEffect(() => {
    if (isTermux && activeTab === "system") {
      setActiveTab("user");
    }
  }, [isTermux, activeTab]);

  const userJobs = overview?.userJobs ?? [];
  const systemJobs = overview?.systemJobs ?? [];
  const activeCount = useMemo(
    () => userJobs.filter((j) => j.enabled).length,
    [userJobs]
  );
  const pausedCount = userJobs.length - activeCount;

  const schedulePreview = describeSchedule(schedule);

  const serverOffset = overview?.utcOffsetMinutes ?? null;
  // Sunucu saat dilimi okunamadıysa bu bilgisayarınki varsayılır.
  const utcOffsetMinutes = serverOffset ?? -now.getTimezoneOffset();

  const upcoming = useMemo(() => {
    const candidates = userJobs.flatMap((job) => {
      const [run] = job.enabled
        ? nextRuns(job.schedule, now, utcOffsetMinutes, 1)
        : [];
      return run ? [{ job, run }] : [];
    });
    return candidates.sort((a, b) => a.run.getTime() - b.run.getTime())[0];
  }, [userJobs, now, utcOffsetMinutes]);

  const openNewForm = () => {
    setEditingLineIndex(null);
    setSchedule("0 3 * * *");
    setCommand("");
    setComment("");
    setEnabled(true);
    setError(null);
    setFormOpen(true);
  };

  const openEditForm = (job: CronJob) => {
    setEditingLineIndex(job.lineIndex);
    setSchedule(job.schedule);
    setCommand(job.command);
    setComment(job.comment ?? "");
    setEnabled(job.enabled);
    setConfirmDeleteLine(null);
    setError(null);
    setFormOpen(true);
  };

  const closeForm = () => {
    setFormOpen(false);
    setEditingLineIndex(null);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeServerId) return;

    const trimmedSchedule = schedule.trim();
    const trimmedCommand = command.trim();
    if (!schedulePreview.valid || !trimmedSchedule) {
      setError(tr("Lütfen geçerli bir cron zamanlama ifadesi girin."));
      return;
    }
    if (!trimmedCommand) {
      setError(tr("Lütfen çalıştırılacak komutu girin."));
      return;
    }

    const input: CronJobInput = {
      schedule: trimmedSchedule,
      command: trimmedCommand,
      comment: comment.trim() ? comment.trim() : undefined,
      enabled,
    };

    setSaving(true);
    setError(null);
    try {
      const updated = await ipcCronSave(activeServerId, editingLineIndex, input);
      setOverview(updated);
      setFormOpen(false);
      setEditingLineIndex(null);
      setActiveTab("user");
    } catch (err) {
      setError(formatErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const handleToggle = async (job: CronJob) => {
    if (!activeServerId) return;
    setBusyLineIndex(job.lineIndex);
    setConfirmDeleteLine(null);
    setError(null);
    try {
      const updated = await ipcCronToggle(activeServerId, job.lineIndex);
      setOverview(updated);
    } catch (err) {
      setError(formatErrorMessage(err));
    } finally {
      setBusyLineIndex(null);
    }
  };

  const handleDelete = async (lineIndex: number) => {
    if (!activeServerId) return;
    setBusyLineIndex(lineIndex);
    setError(null);
    try {
      const updated = await ipcCronDelete(activeServerId, lineIndex);
      setOverview(updated);
      setConfirmDeleteLine(null);
      if (editingLineIndex === lineIndex) {
        setFormOpen(false);
        setEditingLineIndex(null);
      }
    } catch (err) {
      setError(formatErrorMessage(err));
    } finally {
      setBusyLineIndex(null);
    }
  };

  if (!activeServerId) {
    return (
      <div className="mx-auto max-w-[920px] space-y-4">
        <Panel>
          <PanelHeader title={tr("Cron görevleri")} />
          <PanelBody>
            <div className="flex flex-col items-start gap-4 py-4">
              <div className="flex items-center gap-2.5 text-ink">
                <ServerIcon size={18} className="text-accent" />
                <span className="font-sans text-[15px] font-semibold">
                  {tr("Seçili Sunucu Bulunamadı")}
                </span>
              </div>
              <p className="max-w-[540px] text-[13px] text-ink-secondary">
                {tr("Cron görevlerini listelemek, yeni zamanlanmış görev tanımlamak ve sistem zamanlayıcılarını denetlemek için önce Sunucu Kasası üzerinden aktif bir sunucu seçin veya ekleyin.")}
              </p>
              <Button
                variant="primary"
                onClick={() => setActivePage("vault")}
              >
                {tr("06 / Kasa & Zırhlama Sayfasına Git")}
                <ArrowRightIcon size={14} />
              </Button>
            </div>
          </PanelBody>
        </Panel>
      </div>
    );
  }

  const liveCommentLine = comment.trim() ? `# ${comment.trim()}` : null;
  const liveCronLine = `${enabled ? "" : "# "}${
    schedule.trim() || "* * * * *"
  } ${command.trim() || "/usr/bin/command"}`;

  return (
    <div className="space-y-4">
      {/* Üst Başlık ve Eylem Çubuğu */}
      <PageHeader
        pageId="cron"
        meta={
          overview ? (
            <>
              <span>
                {tr("{0} aktif, {1} duraklatılmış görev", activeCount, pausedCount)}
              </span>
              <span>
                {serverOffset === null
                  ? tr("Sunucu saat dilimi okunamadı, saatler bu bilgisayara göre")
                  : tr("Saatler sunucuya göre ({0})", formatUtcOffset(serverOffset))}
              </span>
            </>
          ) : undefined
        }
      >
          <Button
            variant="default"
            onClick={() => void loadCronOverview(activeServerId)}
            disabled={loading}
          >
            <RefreshIcon size={14} />
            {loading ? tr("Yükleniyor...") : tr("Yenile")}
          </Button>
          <Button
            variant="primary"
            onClick={formOpen && editingLineIndex === null ? closeForm : openNewForm}
          >
            <PlusIcon size={14} />
            {tr("Yeni Cron Görevi")}
          </Button>
      </PageHeader>

      {/* Termux cronie bilgilendirmesi */}
      {isTermux && (
        <AlertStrip variant="warn">
          <AlertIcon size={15} className="shrink-0 text-status-warn" />
          <div className="text-[12px] text-ink">
            <span className="font-semibold">{tr("Termux Cron (cronie):")}</span>{" "}
            <span className="text-ink-secondary">
              {tr("Android/Termux ortamında")}{" "}<span className="font-mono">/etc/cron.d</span>{" "}{tr("yoktur. Kullanıcı zamanlamaları için")}{" "}
              <span className="font-mono">pkg install cronie</span>{" "}{tr("ve")}{" "}
              <span className="font-mono">sv up crond</span>{" "}{tr("(veya")}{" "}
              <span className="font-mono">crond</span>{tr(") gerekir.")}
            </span>
          </div>
        </AlertStrip>
      )}

      {/* Hata Bandı */}
      {error && (
        <AlertStrip
          variant="conflict"
          right={
            <Button size="sm" onClick={() => setError(null)}>
              {tr("Kapat")}
            </Button>
          }
        >
          <AlertIcon size={15} className="shrink-0 text-status-err" />
          <span className="text-[12.5px] font-medium text-ink">{error}</span>
        </AlertStrip>
      )}

      {/* Yeni / Düzenle Cron Görevi Paneli */}
      {formOpen && (
        <Panel>
          <PanelHeader
            title={
              editingLineIndex !== null
                ? tr("Cron görevini düzenle · satır #{0}", editingLineIndex + 1)
                : tr("Yeni cron görevi oluştur")
            }
            right={
              <Button size="sm" onClick={closeForm} disabled={saving}>
                {tr("İptal")}
              </Button>
            }
          />
          <PanelBody>
            <form onSubmit={handleSave} className="space-y-4">
              {/* Hızlı Zamanlama Şablonları */}
              <div className="space-y-1.5">
                <span className="block font-sans text-[11.5px] font-semibold text-ink-muted">
                  {tr("Hızlı Zamanlama Şablonları")}
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {SCHEDULE_PRESETS.map((preset) => {
                    const isSelected = schedule.trim() === preset.value;
                    return (
                      <Button
                        key={preset.value}
                        size="sm"
                        variant={isSelected ? "hard" : "default"}
                        onClick={() => setSchedule(preset.value)}
                      >
                        <span>{preset.label}</span>
                        <span className="font-mono text-[10px] opacity-80">
                          {preset.value}
                        </span>
                      </Button>
                    );
                  })}
                </div>
              </div>

              {/* Zamanlama ve İnsan Okunabilir Önizleme */}
              <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
                <div className="space-y-1.5">
                  <label
                    htmlFor="cron-schedule-input"
                    className="block font-sans text-[11.5px] font-semibold text-ink-muted"
                  >
                    {tr("Zamanlama (Cron İfadesi)")}
                  </label>
                  <input
                    id="cron-schedule-input"
                    type="text"
                    value={schedule}
                    onChange={(e) => setSchedule(e.target.value)}
                    placeholder="*/5 * * * *"
                    className="w-full rounded-[2px] border border-hairline bg-surface px-3 py-2 font-mono text-[13px] text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none"
                  />
                </div>

                <div className="space-y-1.5">
                  <span className="block font-sans text-[11.5px] font-semibold text-ink-muted">
                    {tr("Ne zaman çalışır?")}
                  </span>
                  <div className="flex min-h-[38px] items-center gap-2 rounded-[2px] border border-hairline bg-surface px-3 py-2">
                    <Led variant={schedulePreview.valid ? "ok" : "err"} />
                    <span
                      className={`text-[12.5px] font-medium ${
                        schedulePreview.valid ? "text-ink" : "text-status-err"
                      }`}
                    >
                      {schedulePreview.text}
                    </span>
                  </div>
                </div>
              </div>

              {schedulePreview.valid && (
                <ScheduleBreakdown
                  schedule={schedule}
                  now={now}
                  utcOffsetMinutes={utcOffsetMinutes}
                />
              )}

              {/* Komut */}
              <div className="space-y-1.5">
                <label
                  htmlFor="cron-command-input"
                  className="block font-sans text-[11.5px] font-semibold text-ink-muted"
                >
                  {tr("Çalıştırılacak Komut")}
                </label>
                <input
                  id="cron-command-input"
                  type="text"
                  value={command}
                  onChange={(e) => setCommand(e.target.value)}
                  placeholder="/usr/bin/docker system prune -f >> /var/log/docker-prune.log 2>&1"
                  className="w-full rounded-[2px] border border-hairline bg-surface px-3 py-2 font-mono text-[13px] text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none"
                />
                {command.trim() && (
                  <p className="text-[12px] text-ink-secondary">
                    {tr("{0}. Çıktısı: {1}.", explainCommand(command).title, explainCommand(command).output)}
                  </p>
                )}
              </div>

              {/* Açıklama & Başlangıçta Aktif */}
              <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
                <div className="space-y-1.5 lg:col-span-2">
                  <label
                    htmlFor="cron-comment-input"
                    className="block font-sans text-[11.5px] font-semibold text-ink-muted"
                  >
                    {tr("Görevin adı (listede bu ad görünür)")}
                  </label>
                  <input
                    id="cron-comment-input"
                    type="text"
                    value={comment}
                    onChange={(e) => setComment(e.target.value)}
                    placeholder={tr("Gece Docker önbellek temizliği")}
                    className="w-full rounded-[2px] border border-hairline bg-surface px-3 py-2 font-sans text-[13px] text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none"
                  />
                </div>

                <div className="flex items-end">
                  <label className="flex w-full cursor-pointer items-center gap-2.5 rounded-[2px] border border-hairline bg-surface px-3 py-2 text-[12.5px] font-medium text-ink">
                    <input
                      type="checkbox"
                      checked={enabled}
                      onChange={(e) => setEnabled(e.target.checked)}
                      className="h-4 w-4 accent-accent"
                    />
                    <span>{tr("Başlangıçta Aktif")}</span>
                  </label>
                </div>
              </div>

              {/* Canlı crontab satırı önizlemesi */}
              <div className="space-y-1.5">
                <span className="block font-sans text-[11.5px] font-semibold text-ink-muted">
                  {tr("Crontab satırı")}
                </span>
                <div className="overflow-x-auto rounded-[2px] border border-term-border bg-term-bg px-3 py-2.5 font-mono text-[12px] leading-relaxed text-term-ink">
                  {liveCommentLine && (
                    <div className="text-term-muted">{liveCommentLine}</div>
                  )}
                  <div className={enabled ? "text-term-ink" : "text-term-warn"}>
                    {liveCronLine}
                  </div>
                </div>
              </div>

              {/* Kaydet Çubuğu */}
              <div className="flex items-center justify-end gap-2 border-t border-hairline pt-3">
                <Button variant="default" onClick={closeForm} disabled={saving}>
                  {tr("Vazgeç")}
                </Button>
                <Button
                  type="submit"
                  variant="primary"
                  disabled={saving || !schedulePreview.valid || !command.trim()}
                >
                  <CheckIcon size={14} />
                  {saving ? tr("Kaydediliyor...") : tr("Görevi Kaydet")}
                </Button>
              </div>
            </form>
          </PanelBody>
        </Panel>
      )}

      {/* Sekmeler */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-hairline">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setActiveTab("user")}
            className={`cursor-pointer -mb-px border-b-2 px-3 py-2 font-sans text-[11.5px] font-semibold transition-colors ${
              activeTab === "user"
                ? "border-b-accent text-ink"
                : "border-b-transparent text-ink-secondary hover:text-ink"
            }`}
          >
            {tr("Benim görevlerim")}{" "}
            <span className="tabular-mono">({userJobs.length})</span>
          </button>

          {!isTermux && (
            <button
              type="button"
              onClick={() => setActiveTab("system")}
              className={`inline-flex cursor-pointer items-center gap-1.5 -mb-px border-b-2 px-3 py-2 font-sans text-[11.5px] font-semibold transition-colors ${
                activeTab === "system"
                  ? "border-b-accent text-ink"
                  : "border-b-transparent text-ink-secondary hover:text-ink"
              }`}
            >
              <LockIcon size={12} />
              {tr("Sistem görevleri")}{" "}
              <span className="tabular-mono">({systemJobs.length})</span>
            </button>
          )}
        </div>

        {overview?.fetchedAtIso && (
          <span className="pb-1 font-mono text-[10.5px] text-ink-muted tabular-mono">
            {tr("Son okuma: {0}", new Date(overview.fetchedAtIso).toLocaleTimeString(localeTag()))}
          </span>
        )}
      </div>

      {/* Sekme 1: Kullanıcı Crontab Tablosu */}
      {activeTab === "user" && (
        <Panel>
          <PanelHeader
            title={tr("Kullanıcı crontab görevleri")}
            right={
              upcoming && (
                <span className="text-[12px] text-ink-secondary">
                  {tr("Sıradaki:")}{" "}
                  <strong className="font-semibold text-ink">
                    {getCronJobTitle(upcoming.job)}
                  </strong>
                  , {formatRunTime(upcoming.run, now, utcOffsetMinutes)} (
                  {formatTimeUntil(upcoming.run, now)})
                </span>
              )
            }
          />
          {loading && !overview ? (
            <PanelBody>
              <div className="py-6 text-center font-mono text-[12px] text-ink-muted">
                {tr("Sunucu crontab kayıtları okunuyor...")}
              </div>
            </PanelBody>
          ) : userJobs.length === 0 ? (
            <PanelBody>
              <div className="flex flex-col items-start gap-3 py-4">
                <span className="text-[13px] text-ink-secondary">
                  {tr("Aktif kullanıcı crontab listesinde henüz tanımlı görev yok.")}
                </span>
                <Button size="sm" variant="primary" onClick={openNewForm}>
                  <PlusIcon size={13} />
                  {tr("İlk Cron Görevini Ekle")}
                </Button>
              </div>
            </PanelBody>
          ) : (
            <ul className="divide-y divide-hairline">
              {userJobs.map((job) => {
                const isBusy = busyLineIndex === job.lineIndex;
                return (
                  <CronJobRow
                    key={job.id}
                    job={job}
                    now={now}
                    utcOffsetMinutes={utcOffsetMinutes}
                    actions={
                      confirmDeleteLine === job.lineIndex ? (
                        <>
                          <Button
                            size="sm"
                            variant="primary"
                            disabled={isBusy}
                            onClick={() => void handleDelete(job.lineIndex)}
                          >
                            {tr("Silmeyi Onayla")}
                          </Button>
                          <Button
                            size="sm"
                            variant="quiet"
                            disabled={isBusy}
                            onClick={() => setConfirmDeleteLine(null)}
                          >
                            {tr("Vazgeç")}
                          </Button>
                        </>
                      ) : (
                        <>
                          <Button
                            size="sm"
                            variant="quiet"
                            disabled={isBusy}
                            onClick={() => void handleToggle(job)}
                          >
                            {job.enabled ? tr("Duraklat") : tr("Etkinleştir")}
                          </Button>
                          <Button
                            size="sm"
                            variant="quiet"
                            disabled={isBusy}
                            onClick={() => openEditForm(job)}
                          >
                            {tr("Düzenle")}
                          </Button>
                          <Button
                            size="sm"
                            variant="quiet"
                            disabled={isBusy}
                            onClick={() => setConfirmDeleteLine(job.lineIndex)}
                          >
                            {tr("Sil")}
                          </Button>
                        </>
                      )
                    }
                  />
                );
              })}
            </ul>
          )}
        </Panel>
      )}

      {/* Sekme 2: Sistem /etc/cron.d Tablosu (yalnızca Linux) */}
      {!isTermux && activeTab === "system" && (
        <div className="space-y-3">
          <AlertStrip variant="protected">
            <LockIcon size={15} className="shrink-0 text-status-ok" />
            <span className="text-[12.5px] text-ink">
              {tr("Bu görevleri işletim sistemi ve kurulu paketler ekler. Burada yalnızca görüntülenir, değiştirilemez.")}
            </span>
          </AlertStrip>

          <Panel>
            <PanelHeader
              title={tr("Sistem görevleri (/etc/crontab ve /etc/cron.d)")}
              right={
                <Tag variant="protected">
                  <LockIcon size={11} />
                  {tr("Salt-Okunur")}
                </Tag>
              }
            />
            {systemJobs.length === 0 ? (
              <PanelBody>
                <div className="py-5 text-center font-mono text-[12px] text-ink-muted">
                  {tr("/etc/crontab ve /etc/cron.d içinde görev bulunamadı.")}
                </div>
              </PanelBody>
            ) : (
              <ul className="divide-y divide-hairline">
                {systemJobs.map((job) => (
                  <CronJobRow
                    key={job.id}
                    job={job}
                    now={now}
                    utcOffsetMinutes={utcOffsetMinutes}
                  />
                ))}
              </ul>
            )}
          </Panel>
        </div>
      )}
    </div>
  );
}
