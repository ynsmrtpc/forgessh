import { useCallback, useEffect, useMemo, useState } from "react";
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
import { getVisibleNavItems, isTermuxServer } from "../lib/platform";
import type { CronJob, CronJobInput, CronOverview } from "../lib/types";
import { useAppStore } from "../store/useAppStore";

interface SchedulePreset {
  label: string;
  value: string;
}

const SCHEDULE_PRESETS: readonly SchedulePreset[] = [
  { label: "Her 5 dk", value: "*/5 * * * *" },
  { label: "Saatlik", value: "0 * * * *" },
  { label: "Her Gün 03:00", value: "0 3 * * *" },
  { label: "Haftalık Pazar 04:00", value: "0 4 * * 0" },
  { label: "Açılışta", value: "@reboot" },
];

const WEEKDAY_NAMES_TR: Record<string, string> = {
  "0": "Pazar",
  "7": "Pazar",
  "1": "Pazartesi",
  "2": "Salı",
  "3": "Çarşamba",
  "4": "Perşembe",
  "5": "Cuma",
  "6": "Cumartesi",
  sun: "Pazar",
  mon: "Pazartesi",
  tue: "Salı",
  wed: "Çarşamba",
  thu: "Perşembe",
  fri: "Cuma",
  sat: "Cumartesi",
};

const SPECIAL_SCHEDULES_TR: Record<string, string> = {
  "@reboot": "Sunucu açılışında",
  "@yearly": "Yılda bir (1 Ocak 00:00)",
  "@annually": "Yılda bir (1 Ocak 00:00)",
  "@monthly": "Her ayın 1'inde 00:00",
  "@weekly": "Her Pazar 00:00",
  "@daily": "Her gün 00:00",
  "@midnight": "Her gün 00:00",
  "@hourly": "Her saat başı",
};

function padTwo(val: string): string {
  return val.padStart(2, "0");
}

function isSimpleNumber(val: string, min: number, max: number): boolean {
  if (!/^\d+$/.test(val)) return false;
  const n = Number(val);
  return n >= min && n <= max;
}

function isValidCronField(field: string): boolean {
  return /^[0-9*,/-]+$/.test(field) || /^[a-zA-Z0-9*,/-]+$/.test(field);
}

function describeCronSchedule(rawSchedule: string): {
  text: string;
  valid: boolean;
} {
  const trimmed = rawSchedule.trim();
  if (!trimmed) {
    return { text: "Zamanlama ifadesi girin", valid: false };
  }

  const lower = trimmed.toLowerCase();
  if (lower in SPECIAL_SCHEDULES_TR) {
    return { text: SPECIAL_SCHEDULES_TR[lower], valid: true };
  }

  if (trimmed.startsWith("@")) {
    return { text: "Bilinmeyen @şablon ifadesi", valid: false };
  }

  const parts = trimmed.split(/\s+/);
  if (parts.length !== 5 || parts.some((p) => !isValidCronField(p))) {
    return {
      text: "Geçersiz format (5 alan veya @reboot bekleniyor)",
      valid: false,
    };
  }

  const [min, hour, dom, month, dow] = parts;

  if (min === "*" && hour === "*" && dom === "*" && month === "*" && dow === "*") {
    return { text: "Her dakika", valid: true };
  }

  const everyMinMatch = /^\*\/(\d+)$/.exec(min);
  if (everyMinMatch && hour === "*" && dom === "*" && month === "*" && dow === "*") {
    const step = Number(everyMinMatch[1]);
    if (step > 0 && step <= 59) {
      return { text: `Her ${step} dakikada bir`, valid: true };
    }
  }

  const everyHourMatch = /^\*\/(\d+)$/.exec(hour);
  if (min === "0" && everyHourMatch && dom === "*" && month === "*" && dow === "*") {
    const step = Number(everyHourMatch[1]);
    if (step > 0 && step <= 23) {
      return { text: `Her ${step} saatte bir`, valid: true };
    }
  }

  if (min === "0" && hour === "*" && dom === "*" && month === "*" && dow === "*") {
    return { text: "Her saat başı", valid: true };
  }

  if (
    isSimpleNumber(min, 0, 59) &&
    hour === "*" &&
    dom === "*" &&
    month === "*" &&
    dow === "*"
  ) {
    return { text: `Her saatin ${padTwo(min)}. dakikasında`, valid: true };
  }

  if (
    isSimpleNumber(min, 0, 59) &&
    isSimpleNumber(hour, 0, 23) &&
    dom === "*" &&
    month === "*" &&
    dow === "*"
  ) {
    return { text: `Her gün ${padTwo(hour)}:${padTwo(min)}`, valid: true };
  }

  const dowLabel = WEEKDAY_NAMES_TR[dow.toLowerCase()];
  if (
    isSimpleNumber(min, 0, 59) &&
    isSimpleNumber(hour, 0, 23) &&
    dom === "*" &&
    month === "*" &&
    dowLabel
  ) {
    return {
      text: `Haftalık ${dowLabel} ${padTwo(hour)}:${padTwo(min)}`,
      valid: true,
    };
  }

  if (
    isSimpleNumber(min, 0, 59) &&
    isSimpleNumber(hour, 0, 23) &&
    isSimpleNumber(dom, 1, 31) &&
    month === "*" &&
    dow === "*"
  ) {
    return {
      text: `Her ayın ${Number(dom)}. günü ${padTwo(hour)}:${padTwo(min)}`,
      valid: true,
    };
  }

  return { text: `Özel cron zamanlaması (${trimmed})`, valid: true };
}

type CronTab = "user" | "system";

function formatErrorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  if (typeof err === "string") return err;
  return "Cron işlemi sırasında beklenmeyen bir hata oluştu.";
}

export function CronPage() {
  const activeServerId = useAppStore((s) => s.activeServerId);
  const servers = useAppStore((s) => s.servers);
  const inventories = useAppStore((s) => s.inventories);
  const setActivePage = useAppStore((s) => s.setActivePage);

  const activeServer = useMemo(
    () => servers.find((srv) => srv.id === activeServerId) ?? null,
    [servers, activeServerId]
  );
  const activeInventory = activeServer ? inventories[activeServer.id] : undefined;
  const isTermux = isTermuxServer(activeServer, activeInventory);
  const cronIndex =
    getVisibleNavItems(isTermux).find((item) => item.id === "cron")?.index ?? "09";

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

  const loadCronOverview = useCallback(async (serverId: string) => {
    setLoading(true);
    setError(null);
    try {
      const data = await ipcCronList(serverId);
      setOverview(data);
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
  }, [activeServerId, loadCronOverview]);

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

  const schedulePreview = useMemo(
    () => describeCronSchedule(schedule),
    [schedule]
  );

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
      setError("Lütfen geçerli bir cron zamanlama ifadesi girin.");
      return;
    }
    if (!trimmedCommand) {
      setError("Lütfen çalıştırılacak komutu girin.");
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
          <PanelHeader title={`${cronIndex} / CRON GÖREVLERİ & ZAMANLAYICI`} />
          <PanelBody>
            <div className="flex flex-col items-start gap-4 py-4">
              <div className="flex items-center gap-2.5 text-ink">
                <ServerIcon size={18} className="text-accent" />
                <span className="font-display text-[15px] font-bold uppercase tracking-[0.04em]">
                  Seçili Sunucu Bulunamadı
                </span>
              </div>
              <p className="max-w-[540px] text-[13px] text-ink-secondary">
                Cron görevlerini listelemek, yeni zamanlanmış görev tanımlamak ve
                sistem zamanlayıcılarını denetlemek için önce Sunucu Kasası
                üzerinden aktif bir sunucu seçin veya ekleyin.
              </p>
              <Button
                variant="primary"
                onClick={() => setActivePage("vault")}
              >
                06 / Kasa & Zırhlama Sayfasına Git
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
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="font-mono text-[10.5px] uppercase tracking-[0.1em] text-ink-muted">
            {cronIndex} / ZAMANLANMIŞ GÖREV YÖNETİMİ
          </div>
          <div className="mt-0.5 flex flex-wrap items-center gap-2.5">
            <h1 className="font-display text-[20px] font-bold tracking-[-0.01em] text-ink">
              Cron Görevleri & Zamanlayıcı
            </h1>
            {isTermux && <Tag variant="accent">TERMUX</Tag>}
            {activeServer && (
              <Tag variant="default">
                <Led variant={activeServer.connected ? "ok" : "warn"} />
                <span className="tabular-mono">
                  {activeServer.username}@{activeServer.host}
                </span>
              </Tag>
            )}
          </div>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <Button
            variant="default"
            onClick={() => void loadCronOverview(activeServerId)}
            disabled={loading}
          >
            <RefreshIcon size={14} />
            {loading ? "Yükleniyor..." : "Yenile"}
          </Button>
          <Button
            variant="primary"
            onClick={formOpen && editingLineIndex === null ? closeForm : openNewForm}
          >
            <PlusIcon size={14} />
            Yeni Cron Görevi
          </Button>
        </div>
      </div>

      {/* Termux cronie bilgilendirmesi */}
      {isTermux && (
        <AlertStrip variant="warn">
          <AlertIcon size={15} className="shrink-0 text-status-warn" />
          <div className="text-[12px] text-ink">
            <span className="font-semibold">Termux Cron (cronie):</span>{" "}
            <span className="text-ink-secondary">
              Android/Termux ortamında <span className="font-mono">/etc/cron.d</span>{" "}
              yoktur. Kullanıcı zamanlamaları için{" "}
              <span className="font-mono">pkg install cronie</span> ve{" "}
              <span className="font-mono">sv up crond</span> (veya{" "}
              <span className="font-mono">crond</span>) gerekir.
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
              Kapat
            </Button>
          }
        >
          <AlertIcon size={15} className="shrink-0 text-status-err" />
          <span className="text-[12.5px] font-medium text-ink">{error}</span>
        </AlertStrip>
      )}

      {/* 4'lü Endüstriyel Metrik Izgarası */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Panel className="min-w-0 overflow-hidden">
          <PanelBody className="flex flex-col gap-1.5">
            <span className="truncate font-display text-[10.5px] font-bold uppercase tracking-[0.08em] text-ink-muted">
              Toplam Kullanıcı Görevi
            </span>
            <span className="tabular-mono text-[24px] font-bold leading-none text-ink">
              {userJobs.length}
            </span>
            <span className="truncate font-mono text-[11px] text-ink-secondary">
              crontab -l
            </span>
          </PanelBody>
        </Panel>

        <Panel className="min-w-0 overflow-hidden">
          <PanelBody className="flex flex-col gap-1.5">
            <div className="flex items-center gap-1.5">
              <Led variant="ok" />
              <span className="truncate font-display text-[10.5px] font-bold uppercase tracking-[0.08em] text-ink-muted">
                Aktif
              </span>
            </div>
            <span className="tabular-mono text-[24px] font-bold leading-none text-status-ok">
              {activeCount}
            </span>
            <span className="truncate font-mono text-[11px] text-ink-secondary">
              Zamanlamada çalışıyor
            </span>
          </PanelBody>
        </Panel>

        <Panel className="min-w-0 overflow-hidden">
          <PanelBody className="flex flex-col gap-1.5">
            <div className="flex items-center gap-1.5">
              <Led variant="warn" />
              <span className="truncate font-display text-[10.5px] font-bold uppercase tracking-[0.08em] text-ink-muted">
                Duraklatılmış
              </span>
            </div>
            <span className="tabular-mono text-[24px] font-bold leading-none text-status-warn">
              {pausedCount}
            </span>
            <span className="truncate font-mono text-[11px] text-ink-secondary">
              Yorum satırı (#) ile pasif
            </span>
          </PanelBody>
        </Panel>

        <Panel className="min-w-0 overflow-hidden">
          <PanelBody className="flex flex-col gap-1.5">
            <span className="truncate font-display text-[10.5px] font-bold uppercase tracking-[0.08em] text-ink-muted">
              Sistem Cron (/etc/cron.d)
            </span>
            <span className="tabular-mono text-[24px] font-bold leading-none text-ink">
              {systemJobs.length}
            </span>
            <span className="truncate font-mono text-[11px] text-ink-secondary">
              Salt-okunur denetim
            </span>
          </PanelBody>
        </Panel>
      </div>

      {/* Yeni / Düzenle Cron Görevi Paneli */}
      {formOpen && (
        <Panel className="border-hard">
          <PanelHeader
            title={
              editingLineIndex !== null
                ? `CRON GÖREVİNİ DÜZENLE · SATIR #${editingLineIndex + 1}`
                : "YENİ CRON GÖREVİ OLUŞTUR"
            }
            right={
              <Button size="sm" onClick={closeForm} disabled={saving}>
                İptal
              </Button>
            }
          />
          <PanelBody>
            <form onSubmit={handleSave} className="space-y-4">
              {/* Hızlı Zamanlama Şablonları */}
              <div className="space-y-1.5">
                <span className="block font-display text-[10.5px] font-bold uppercase tracking-[0.08em] text-ink-muted">
                  Hızlı Zamanlama Şablonları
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
                    className="block font-display text-[10.5px] font-bold uppercase tracking-[0.08em] text-ink-muted"
                  >
                    Zamanlama (Cron İfadesi)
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
                  <span className="block font-display text-[10.5px] font-bold uppercase tracking-[0.08em] text-ink-muted">
                    Türkçe Zamanlama Önizlemesi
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

              {/* Komut */}
              <div className="space-y-1.5">
                <label
                  htmlFor="cron-command-input"
                  className="block font-display text-[10.5px] font-bold uppercase tracking-[0.08em] text-ink-muted"
                >
                  Çalıştırılacak Komut
                </label>
                <input
                  id="cron-command-input"
                  type="text"
                  value={command}
                  onChange={(e) => setCommand(e.target.value)}
                  placeholder="/usr/bin/docker system prune -f >> /var/log/docker-prune.log 2>&1"
                  className="w-full rounded-[2px] border border-hairline bg-surface px-3 py-2 font-mono text-[13px] text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none"
                />
              </div>

              {/* Açıklama & Başlangıçta Aktif */}
              <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
                <div className="space-y-1.5 lg:col-span-2">
                  <label
                    htmlFor="cron-comment-input"
                    className="block font-display text-[10.5px] font-bold uppercase tracking-[0.08em] text-ink-muted"
                  >
                    Açıklama / Not (Opsiyonel)
                  </label>
                  <input
                    id="cron-comment-input"
                    type="text"
                    value={comment}
                    onChange={(e) => setComment(e.target.value)}
                    placeholder="Gece Docker önbellek temizliği"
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
                    <span>Başlangıçta Aktif</span>
                  </label>
                </div>
              </div>

              {/* Canlı Crontab Satırı Önizlemesi */}
              <div className="space-y-1.5">
                <span className="block font-display text-[10.5px] font-bold uppercase tracking-[0.08em] text-ink-muted">
                  Canlı Crontab Satırı Önizlemesi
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
                  Vazgeç
                </Button>
                <Button
                  type="submit"
                  variant="primary"
                  disabled={saving || !schedulePreview.valid || !command.trim()}
                >
                  <CheckIcon size={14} />
                  {saving ? "Kaydediliyor..." : "Görevi Kaydet"}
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
            className={`cursor-pointer rounded-t-[2px] border border-b-0 px-3.5 py-2 font-display text-[11.5px] font-bold uppercase tracking-[0.06em] transition-colors ${
              activeTab === "user"
                ? "border-hard bg-card text-accent"
                : "border-transparent bg-transparent text-ink-secondary hover:text-ink"
            }`}
          >
            Kullanıcı Crontab{" "}
            <span className="tabular-mono">({userJobs.length})</span>
          </button>

          {!isTermux && (
            <button
              type="button"
              onClick={() => setActiveTab("system")}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-t-[2px] border border-b-0 px-3.5 py-2 font-display text-[11.5px] font-bold uppercase tracking-[0.06em] transition-colors ${
                activeTab === "system"
                  ? "border-hard bg-card text-accent"
                  : "border-transparent bg-transparent text-ink-secondary hover:text-ink"
              }`}
            >
              <LockIcon size={12} />
              Sistem /etc/cron.d{" "}
              <span className="tabular-mono">({systemJobs.length})</span>
            </button>
          )}
        </div>

        {overview?.fetchedAtIso && (
          <span className="pb-1 font-mono text-[10.5px] text-ink-muted tabular-mono">
            Son okuma: {new Date(overview.fetchedAtIso).toLocaleTimeString("tr-TR")}
          </span>
        )}
      </div>

      {/* Sekme 1: Kullanıcı Crontab Tablosu */}
      {activeTab === "user" && (
        <Panel>
          <PanelHeader
            title="KULLANICI CRONTAB GÖREVLERİ"
            right={
              <Tag variant="default">
                <span className="tabular-mono">{userJobs.length} kayıt</span>
              </Tag>
            }
          />
          {loading && !overview ? (
            <PanelBody>
              <div className="py-6 text-center font-mono text-[12px] text-ink-muted">
                Sunucu crontab kayıtları okunuyor...
              </div>
            </PanelBody>
          ) : userJobs.length === 0 ? (
            <PanelBody>
              <div className="flex flex-col items-start gap-3 py-4">
                <span className="text-[13px] text-ink-secondary">
                  Aktif kullanıcı crontab listesinde henüz tanımlı görev yok.
                </span>
                <Button size="sm" variant="primary" onClick={openNewForm}>
                  <PlusIcon size={13} />
                  İlk Cron Görevini Ekle
                </Button>
              </div>
            </PanelBody>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="border-b border-hairline bg-surface font-display text-[10.5px] font-bold uppercase tracking-[0.08em] text-ink-muted">
                    <th className="px-3.5 py-2.5">Durum</th>
                    <th className="px-3.5 py-2.5">Zamanlama</th>
                    <th className="px-3.5 py-2.5">Komut</th>
                    <th className="px-3.5 py-2.5">Not</th>
                    <th className="px-3.5 py-2.5 text-right">İşlemler</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-hairline">
                  {userJobs.map((job) => {
                    const isBusy = busyLineIndex === job.lineIndex;
                    const isConfirmingDelete = confirmDeleteLine === job.lineIndex;
                    const desc = describeCronSchedule(job.schedule);
                    return (
                      <tr
                        key={job.id}
                        className="transition-colors hover:bg-hover"
                      >
                        <td className="whitespace-nowrap px-3.5 py-2.5 align-middle">
                          <div className="flex items-center gap-2">
                            <Led variant={job.enabled ? "ok" : "warn"} />
                            <span
                              className={`font-mono text-[11px] font-semibold ${
                                job.enabled
                                  ? "text-status-ok"
                                  : "text-status-warn"
                              }`}
                            >
                              {job.enabled ? "Aktif" : "Duraklatıldı"}
                            </span>
                          </div>
                        </td>

                        <td className="whitespace-nowrap px-3.5 py-2.5 align-middle">
                          <div className="flex flex-col gap-0.5">
                            <Tag
                              variant={job.enabled ? "default" : "warn"}
                              className="w-fit tabular-mono"
                            >
                              {job.schedule}
                            </Tag>
                            <span className="text-[11px] text-ink-muted">
                              {desc.text}
                            </span>
                          </div>
                        </td>

                        <td className="max-w-[420px] px-3.5 py-2.5 align-middle">
                          <code
                            className={`block break-all font-mono text-[12px] ${
                              job.enabled
                                ? "text-ink"
                                : "text-ink-muted line-through"
                            }`}
                          >
                            {job.command}
                          </code>
                        </td>

                        <td className="max-w-[200px] px-3.5 py-2.5 align-middle text-[12px] text-ink-secondary">
                          {job.comment ? (
                            <span className="break-words">{job.comment}</span>
                          ) : (
                            <span className="font-mono text-ink-muted">—</span>
                          )}
                        </td>

                        <td className="whitespace-nowrap px-3.5 py-2.5 text-right align-middle">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            <Button
                              size="sm"
                              disabled={isBusy}
                              onClick={() => void handleToggle(job)}
                            >
                              {job.enabled ? "Duraklat" : "Etkinleştir"}
                            </Button>

                            <Button
                              size="sm"
                              disabled={isBusy}
                              onClick={() => openEditForm(job)}
                            >
                              Düzenle
                            </Button>

                            {isConfirmingDelete ? (
                              <>
                                <Button
                                  size="sm"
                                  variant="primary"
                                  disabled={isBusy}
                                  onClick={() => void handleDelete(job.lineIndex)}
                                >
                                  Silmeyi Onayla
                                </Button>
                                <Button
                                  size="sm"
                                  disabled={isBusy}
                                  onClick={() => setConfirmDeleteLine(null)}
                                >
                                  Vazgeç
                                </Button>
                              </>
                            ) : (
                              <Button
                                size="sm"
                                disabled={isBusy}
                                onClick={() => setConfirmDeleteLine(job.lineIndex)}
                              >
                                Sil
                              </Button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
      )}

      {/* Sekme 2: Sistem /etc/cron.d Tablosu (yalnızca Linux) */}
      {!isTermux && activeTab === "system" && (
        <div className="space-y-3">
          <AlertStrip variant="protected">
            <LockIcon size={15} className="shrink-0 text-status-ok" />
            <span className="text-[12.5px] text-ink">
              Sistem cron dosyaları tahribatsız keşif kuralı gereği salt-okunur
              görüntülenir.
            </span>
          </AlertStrip>

          <Panel>
            <PanelHeader
              title="SİSTEM ZAMANLAYICILARI (/etc/cron.d & /etc/crontab)"
              right={
                <Tag variant="protected">
                  <LockIcon size={11} />
                  Salt-Okunur
                </Tag>
              }
            />
            {systemJobs.length === 0 ? (
              <PanelBody>
                <div className="py-5 text-center font-mono text-[12px] text-ink-muted">
                  /etc/cron.d altında sistem cron kaydı bulunamadı.
                </div>
              </PanelBody>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left">
                  <thead>
                    <tr className="border-b border-hairline bg-surface font-display text-[10.5px] font-bold uppercase tracking-[0.08em] text-ink-muted">
                      <th className="px-3.5 py-2.5">Dosya</th>
                      <th className="px-3.5 py-2.5">Zamanlama</th>
                      <th className="px-3.5 py-2.5">Komut</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-hairline">
                    {systemJobs.map((job) => (
                      <tr
                        key={job.id}
                        className="transition-colors hover:bg-hover"
                      >
                        <td className="whitespace-nowrap px-3.5 py-2.5 align-middle">
                          <Tag variant="protected" className="tabular-mono">
                            <LockIcon size={11} />
                            {job.source}
                          </Tag>
                        </td>
                        <td className="whitespace-nowrap px-3.5 py-2.5 align-middle">
                          <Tag variant="default" className="tabular-mono">
                            {job.schedule}
                          </Tag>
                        </td>
                        <td className="px-3.5 py-2.5 align-middle">
                          <code className="block break-all font-mono text-[12px] text-ink">
                            {job.command}
                          </code>
                          {job.comment && (
                            <span className="mt-0.5 block text-[11px] text-ink-muted">
                              # {job.comment}
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>
        </div>
      )}
    </div>
  );
}
