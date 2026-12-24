import { useState, type ReactNode } from "react";
import { explainCommand } from "../../lib/cronCommand";
import {
  describeSchedule,
  formatRunTime,
  formatTimeUntil,
  nextRuns,
} from "../../lib/cronSchedule";
import type { CronJob } from "../../lib/types";
import { ChevronDownIcon, Led, Tag } from "../ui";
import { ScheduleBreakdown } from "./ScheduleBreakdown";
import { tr } from "../../lib/tr";

export interface CronJobRowProps {
  job: CronJob;
  now: Date;
  utcOffsetMinutes: number;
  actions?: ReactNode;
}

export function getCronJobTitle(job: CronJob): string {
  return job.comment || job.heading || explainCommand(job.command).title;
}

/** Tek bir cron görevi: ne yaptığı, ne zaman çalıştığı ve istenirse teknik ayrıntısı. */
export function CronJobRow({ job, now, utcOffsetMinutes, actions }: CronJobRowProps) {
  const [open, setOpen] = useState(false);
  const info = explainCommand(job.command);
  const title = getCronJobTitle(job);
  const schedule = describeSchedule(job.schedule);
  const [next] = job.enabled
    ? nextRuns(job.schedule, now, utcOffsetMinutes, 1)
    : [];

  const facts: [label: string, value: string][] = [
    [tr("Ne yapar"), info.title],
    ...info.notes.map((note): [string, string] => [tr("Not"), note]),
    [tr("Çıktısı"), info.output],
  ];
  if (job.runAs) facts.push([tr("Çalıştıran"), job.runAs]);
  if (job.source.startsWith("/")) facts.push([tr("Dosya"), job.source]);

  return (
    <li className="px-3.5 py-3">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="flex min-w-0 flex-1 basis-[340px] gap-3">
          <Led variant={job.enabled ? "ok" : "warn"} className="mt-[7px]" />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`break-words text-[14px] font-semibold ${
                  job.enabled ? "text-ink" : "text-ink-secondary"
                }`}
              >
                {title}
              </span>
              {!job.enabled && <Tag variant="warn">{tr("Duraklatıldı")}</Tag>}
            </div>
            <div className="mt-0.5 flex flex-wrap gap-x-3 text-[12.5px]">
              <span className="font-medium text-ink">{schedule.text}</span>
              {next && (
                <span className="text-ink-secondary">
                  {tr("Sıradaki: {0} ({1})", formatRunTime(next, now, utcOffsetMinutes), formatTimeUntil(next, now))}
                </span>
              )}
            </div>
            {title !== info.title && (
              <div className="mt-0.5 text-[12px] text-ink-secondary">
                {info.title}
              </div>
            )}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {actions}
          <button
            type="button"
            aria-expanded={open}
            onClick={() => setOpen((prev) => !prev)}
            className="inline-flex cursor-pointer items-center gap-1 rounded-[2px] border border-transparent px-2 py-[5px] text-[12px] font-semibold text-ink-secondary hover:border-hairline hover:text-ink"
          >
            {tr("Ayrıntı")}
            <ChevronDownIcon size={12} className={open ? "rotate-180" : ""} />
          </button>
        </div>
      </div>

      {open && (
        <div className="mt-3 space-y-3 rounded-[2px] border border-hairline bg-surface p-3 lg:ml-[18px]">
          <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 text-[12.5px]">
            {facts.map(([label, value]) => (
              <div key={`${label}-${value}`} className="contents">
                <dt className="text-ink-muted">{label}</dt>
                <dd className="break-words text-ink">{value}</dd>
              </div>
            ))}
          </dl>
          <ScheduleBreakdown
            schedule={job.schedule}
            now={now}
            utcOffsetMinutes={utcOffsetMinutes}
          />
          <div>
            <div className="mb-1.5 text-[11.5px] font-semibold text-ink-muted">
              {tr("Crontab satırı")}
            </div>
            <code className="block whitespace-pre-wrap break-all rounded-[2px] border border-term-border bg-term-bg px-3 py-2 font-mono text-[12px] leading-relaxed text-term-ink">
              <span className="text-term-warn">{job.schedule}</span>{" "}
              {job.runAs && <span className="text-term-muted">{job.runAs} </span>}
              {job.command}
            </code>
          </div>
        </div>
      )}
    </li>
  );
}
