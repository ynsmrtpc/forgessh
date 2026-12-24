import {
  explainFields,
  formatRunTime,
  formatTimeUntil,
  nextRuns,
} from "../../lib/cronSchedule";
import { tr } from "../../lib/tr";

export interface ScheduleBreakdownProps {
  schedule: string;
  now: Date;
  utcOffsetMinutes: number;
}

/** Cron ifadesinin beş alanını ve sıradaki çalışma zamanlarını gösterir. */
export function ScheduleBreakdown({
  schedule,
  now,
  utcOffsetMinutes,
}: ScheduleBreakdownProps) {
  const fields = explainFields(schedule);
  if (fields.length === 0) return null;
  const runs = nextRuns(schedule, now, utcOffsetMinutes, 4);

  return (
    <div className="grid gap-3 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      <div>
        <div className="mb-1.5 text-[11.5px] font-semibold text-ink-muted">
          {tr("İfadenin okunuşu")}
        </div>
        <dl className="grid grid-cols-5 divide-x divide-hairline rounded-[2px] border border-hairline bg-card">
          {fields.map((field) => (
            <div key={field.label} className="min-w-0 px-2.5 py-2">
              <dd className="break-all font-mono text-[14px] font-semibold text-accent">
                {field.raw}
              </dd>
              <dt className="mt-1 text-[11.5px] font-medium text-ink">
                {field.label}
              </dt>
              <dd className="break-words text-[11.5px] text-ink-secondary">
                {field.meaning}
              </dd>
            </div>
          ))}
        </dl>
      </div>
      <div>
        <div className="mb-1.5 text-[11.5px] font-semibold text-ink-muted">
          {tr("Sıradaki çalışmalar")}
        </div>
        {runs.length === 0 ? (
          <p className="text-[12px] text-status-warn">
            {tr("Bu ifadeye uyan bir tarih yok; görev hiç çalışmaz.")}
          </p>
        ) : (
          <ol className="space-y-1 text-[12px]">
            {runs.map((run) => (
              <li key={run.getTime()} className="flex justify-between gap-3">
                <span className="text-ink">
                  {formatRunTime(run, now, utcOffsetMinutes)}
                </span>
                <span className="shrink-0 text-ink-muted">
                  {formatTimeUntil(run, now)}
                </span>
              </li>
            ))}
          </ol>
        )}
      </div>
    </div>
  );
}
