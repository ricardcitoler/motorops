import { Segmented } from "@/components/segmented";
import { PageTitle } from "@/components/page-title";
import { Suspense } from "react";
import { useLocale, useTranslations } from "next-intl";
import { getLocale, getTranslations } from "next-intl/server";
import Link from "next/link";
import {
  can,
  dateInZone,
  formatDuration,
  leftOpen,
  overlapMs,
  zonedToUtc,
  type AttendanceDto,
  type EmployeeDto,
  type Page,
  type TimeOffDto,
  type WorkSessionDto,
  vehicleTag,
} from "@motorops/shared";
import { AutoRefresh } from "@/components/auto-refresh";
import { DotBadge, type Tone } from "@/components/dot-badge";
import { Forbidden } from "@/components/list-page";
import { PeriodNav } from "@/components/period-nav";
import { absentOn, getTimeOff, TimeOffNotice } from "@/components/time-off";
import { apiGet, getMe } from "@/lib/api.server";
import { addDays, formatLongDate, formatTime, mondayOf } from "@/lib/format";
import { loadParams, serialize } from "@/lib/search-params";
import { pageTitle } from "@/i18n/metadata";

export const generateMetadata = pageTitle("planning");

// Day view, in rem so that it grows with the text size each person picks.
const HOUR = 3.5; // an hour, at least
const BLOCK = 2.625; // the shortest job: two lines of text and the gap to the next one
const TALL = 3.625; // from here on the time has its own line
const WEEK_FROM = 6; // span of the daily bar in the week view
const WEEK_TO = 22;

export default async function PlanningPage({ searchParams }: PageProps<"/planificacion">) {
  const t = await getTranslations("planning");
  return (
    <section className="grid grid-cols-1 gap-6">
      <PageTitle>{t("title")}</PageTitle>
      <Suspense fallback={<p className="text-muted-foreground">{t("loading")}</p>}>
        <Planning searchParams={searchParams} />
      </Suspense>
    </section>
  );
}

async function Planning({ searchParams }: Pick<PageProps<"/planificacion">, "searchParams">) {
  const { fecha, vista } = await loadParams.planning(searchParams);
  const me = await getMe();
  const t = await getTranslations("planning");
  if (!can(me, "time.viewAll")) return <Forbidden what="planning" />;
  const locale = await getLocale();

  const timeZone = me.organization.timezone;
  const now = new Date();
  const today = dateInZone(now, timeZone);
  const date = fecha ?? today;
  const week = vista === "semana";
  // The week starts on Monday.
  const monday = mondayOf(date);
  const first = week ? monday : date;
  const days = week ? 7 : 1;
  const q = new URLSearchParams({ from: zonedToUtc(`${first}T00:00`, timeZone), to: zonedToUtc(`${addDays(first, days)}T00:00`, timeZone) });

  const [employees, attendance, sessions, timeOff] = await Promise.all([
    apiGet<Page<EmployeeDto>>("/employees?pageSize=100").then((p) => p.items.filter((e) => e.active)),
    apiGet<AttendanceDto[]>(`/attendance?${q}`),
    apiGet<WorkSessionDto[]>(`/work-sessions?${q}`),
    getTimeOff(first, addDays(first, days - 1)),
  ]);
  const href = (fecha: string, v: "dia" | "semana" = vista) => serialize.planning("/planificacion", { fecha, vista: v });
  const isCurrent = week ? monday === mondayOf(today) : date === today;

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <PeriodNav
          label={week ? t("weekOf", { date: formatLongDate(monday, locale, { day: "numeric", month: "long", year: "numeric" }) }) : formatLongDate(date, locale)}
          value={date}
          week={week}
          prev={href(addDays(date, week ? -7 : -1))}
          next={href(addDays(date, week ? 7 : 1))}
          prevLabel={week ? t("prevWeek") : t("prevDay")}
          nextLabel={week ? t("nextWeek") : t("nextDay")}
          current={{ value: today, href: href(today), label: week ? t("thisWeek") : t("today") }}
        />
        <Segmented
          label={t("view")}
          options={(["dia", "semana"] as const).map((v) => ({ href: href(date, v), label: v === "dia" ? t("day") : t("week"), active: (v === "semana") === week }))}
        />
      </div>
      <TimeOffNotice timeOff={timeOff} single={!week} />
      {isCurrent && <AutoRefresh seconds={60} />}
      {employees.length === 0 ? (
        <p className="text-muted-foreground">{t("noEmployees")}</p>
      ) : week ? (
        <WeekView timeOff={timeOff} monday={monday} employees={employees} sessions={sessions} timeZone={timeZone} now={now} href={href} />
      ) : (
        <DayView timeOff={timeOff} date={date} employees={employees} attendance={attendance} sessions={sessions} timeZone={timeZone} now={now} live={date === today} />
      )}
    </>
  );
}

/**
 * Minute of the day → rem from the top. An hour measures HOUR, but time stretches where a job would be too short to read:
 * all columns share the scale, so what happened at the same time stays level and nothing covers anything.
 */
function dayScale(from: number, to: number, jobs: { start: number; end: number }[]) {
  const hours = Array.from({ length: to - from + 1 }, (_, i) => (from + i) * 60);
  const points = [...new Set([...hours, ...jobs.flatMap((j) => [j.start, j.end])])].sort((a, b) => a - b);
  const top = new Map([[points[0], 0]]);
  for (let i = 1; i < points.length; i++) {
    const natural = top.get(points[i - 1])! + ((points[i] - points[i - 1]) / 60) * HOUR;
    top.set(points[i], Math.max(natural, ...jobs.filter((j) => j.end === points[i] && j.start < j.end).map((j) => top.get(j.start)! + BLOCK)));
  }
  return (minute: number) => {
    const i = Math.max(1, points.findIndex((p) => p >= minute));
    const [a, b] = [points[i - 1], points[i]];
    return top.get(a)! + ((minute - a) / (b - a)) * (top.get(b)! - top.get(a)!);
  };
}

function DayView({
  timeOff,
  date,
  employees,
  attendance: allAttendance,
  sessions: allSessions,
  timeZone,
  now,
  live,
}: {
  timeOff: TimeOffDto;
  date: string;
  employees: EmployeeDto[];
  attendance: AttendanceDto[];
  sessions: WorkSessionDto[];
  timeZone: string;
  now: Date;
  live: boolean;
}) {
  const dayStart = Date.parse(zonedToUtc(`${date}T00:00`, timeZone));
  const dayEnd = Date.parse(zonedToUtc(`${addDays(date, 1)}T00:00`, timeZone));
  // What is still open also comes for the days ahead, where it has not happened yet.
  const attendance = allAttendance.filter((a) => a.clockOut || +now > dayStart);
  const sessions = allSessions.filter((s) => s.endedAt || +now > dayStart);
  // ponytail: minutes since midnight on a continuous clock; on the day the clocks change, blocks are shifted by an hour.
  const at = (time: string | Date) => (Math.min(Math.max(+new Date(time), dayStart), dayEnd) - dayStart) / 60_000;
  const rows = [...attendance.map((a) => [a.clockIn, a.clockOut] as const), ...sessions.map((s) => [s.startedAt, s.endedAt] as const)];
  // Something left open on an earlier day does not stretch this one back to midnight.
  const starts = [...rows.filter(([start, end]) => end || Date.parse(start) >= dayStart).map(([start]) => at(start)), ...(live ? [at(now)] : [])];
  const ends = [...rows.flatMap(([, end]) => (end ? [at(end)] : [])), ...(live ? [at(now)] : [])];
  const from = Math.min(7, ...starts.map((m) => Math.floor(m / 60)));
  const to = Math.min(24, Math.max(19, ...starts.map((m) => Math.floor(m / 60) + 1), ...ends.map((m) => Math.ceil(m / 60))));
  // Without an end it reaches now and, on a past day, the end of the grid: nobody knows when it finished.
  const minute = (time: string | null) => (time || live ? Math.min(Math.max(at(time ?? now), from * 60), to * 60) : to * 60);
  const scale = dayScale(from, to, sessions.map((s) => ({ start: minute(s.startedAt), end: minute(s.endedAt) })));
  const y = (time: string | null) => scale(minute(time));
  const height = `${scale(to * 60)}rem`;
  const hours = Array.from({ length: to - from }, (_, i) => from + i);
  const nowY = live ? y(null) : null;
  const t = useTranslations("planning");
  const locale = useLocale();
  const day = (iso: string) => dateInZone(new Date(iso), timeZone);
  const span = (s: WorkSessionDto) => {
    const start = `${day(s.startedAt) === date ? "" : `${formatLongDate(day(s.startedAt), locale, { day: "numeric", month: "short" })}, `}${formatTime(s.startedAt, timeZone)}`;
    return !leftOpen(s, timeZone, now) ? `${start}–${s.endedAt ? formatTime(s.endedAt, timeZone) : t("now")}` : t("leftOpen", { time: start });
  };

  return (
    <div className="overflow-x-auto rounded-xl bg-card ring-1 ring-border">
      <div className="grid min-w-fit" style={{ gridTemplateColumns: `3.5rem repeat(${employees.length}, minmax(11rem, 1fr))` }}>
        <div className="sticky left-0 z-20 border-b bg-card" />
        {employees.map((e) => {
          const own = sessions.filter((s) => s.employeeId === e.id);
          const worked = own.filter((s) => !leftOpen(s, timeZone, now)).reduce((ms, s) => ms + overlapMs(s.startedAt, s.endedAt, new Date(dayStart), new Date(dayEnd), now), 0);
          return (
            <div key={e.id} className="grid content-start gap-1.5 border-b border-l px-3 py-3">
              <p className="truncate font-medium">{e.name}</p>
              {absentOn(timeOff, e.id, date) && !attendance.some((a) => a.employeeId === e.id) ? <Away absence={absentOn(timeOff, e.id, date)!} /> : live ? <NowStatus employee={e} attendance={attendance} sessions={own} /> : null}
              <p className="text-xs text-muted-foreground tabular-nums">{t("worked", { time: formatDuration(worked) })}</p>
              {own.some((s) => leftOpen(s, timeZone, now)) && <p className="text-xs text-signal">{t("openJob")}</p>}
            </div>
          );
        })}

        <div className="sticky left-0 z-20 bg-card" style={{ height }}>
          {hours.map((h) => (
            <span key={h} className="absolute right-2 -translate-y-1/2 font-mono text-[11px] text-muted-foreground tabular-nums" style={{ top: `${scale(h * 60)}rem` }}>
              {h > from ? `${String(h).padStart(2, "0")}:00` : ""}
            </span>
          ))}
        </div>
        {employees.map((e) => (
          <div key={e.id} className="relative border-l" style={{ height }}>
            {hours.map((h) => (
              <div key={h} aria-hidden className="absolute inset-x-0 h-px bg-border" style={{ top: `${scale(h * 60)}rem` }} />
            ))}
            {attendance
              .filter((a) => a.employeeId === e.id)
              .map((a) => (
                <div key={a.id}>
                  {/* Attendance: from clock-in to clock-out (or until now). */}
                  <div className="absolute inset-x-0 bg-muted/70" style={{ top: `${y(a.clockIn)}rem`, height: `${Math.max(y(a.clockOut) - y(a.clockIn), 0.125)}rem` }} />
                  {a.breaks.map((b) => (
                    <div
                      key={b.id}
                      title={t("break", { time: `${formatTime(b.startAt, timeZone)}${b.endAt ? `–${formatTime(b.endAt, timeZone)}` : ""}` })}
                      className="absolute inset-x-0 bg-card/80 bg-[repeating-linear-gradient(135deg,var(--border)_0_1px,transparent_1px_6px)]"
                      style={{ top: `${y(b.startAt)}rem`, height: `${Math.max(y(b.endAt) - y(b.startAt), 0.125)}rem` }}
                    />
                  ))}
                </div>
              ))}
            {sessions
              .filter((s) => s.employeeId === e.id)
              .map((s) => {
                const active = !s.endedAt;
                const h = Math.max(y(s.endedAt) - y(s.startedAt), BLOCK);
                const muted = active ? "" : "text-muted-foreground";
                return (
                  <Link
                    key={s.id}
                    href={`/ordenes/${s.workOrderId}`}
                    title={`${s.workOrderCode} · ${vehicleTag(s)}${s.taskDescription ? ` · ${s.taskDescription}` : ""} · ${span(s)}`}
                    className={`absolute inset-x-1.5 z-10 overflow-hidden rounded-md px-2 py-1 text-xs leading-4 ring-1 transition-colors ${
                      active ? (!leftOpen(s, timeZone, now) ? "bg-info-soft text-info ring-info/50 hover:bg-info-soft/70" : "bg-signal-soft text-signal ring-signal/50 hover:bg-signal-soft/70") : "bg-card shadow-xs ring-border hover:bg-muted"
                    }`}
                    data-slot="job"
                    style={{ top: `${y(s.startedAt)}rem`, height: `${h - 0.125}rem` }}
                  >
                    <span className="flex items-baseline justify-between gap-2">
                      <span className="font-mono font-medium">{vehicleTag(s)}</span>
                      <span className={`font-mono text-[11px] ${muted}`}>{s.workOrderCode}</span>
                    </span>
                    {h >= TALL ? (
                      <>
                        <span className="block truncate">{s.taskDescription ?? t("noTask")}</span>
                        <span className={`block truncate tabular-nums ${muted}`}>{span(s)}</span>
                      </>
                    ) : (
                      <span className="block truncate">
                        <span className={`tabular-nums ${muted}`}>{span(s)}</span> {s.taskDescription ?? t("noTask")}
                      </span>
                    )}
                  </Link>
                );
              })}
            {nowY !== null && <div aria-hidden className="absolute inset-x-0 z-10 h-0.5 bg-signal" style={{ top: `${nowY}rem` }} />}
          </div>
        ))}
      </div>
    </div>
  );
}

/** Why they are away that day. */
function Away({ absence }: { absence: TimeOffDto["absences"][number] }) {
  const kind = useTranslations("enums.absenceKind");
  return (
    <DotBadge tone="off" className="w-fit">
      {kind(absence.kind ?? "OTHER")}
    </DotBadge>
  );
}

/** What they are doing now: working on a work order, on a break, clocked in without a work order or out. */
function NowStatus({ employee, attendance, sessions }: { employee: EmployeeDto; attendance: AttendanceDto[]; sessions: WorkSessionDto[] }) {
  const active = sessions.find((s) => !s.endedAt);
  const present = attendance.find((a) => a.employeeId === employee.id && !a.clockOut);
  const onBreak = present?.breaks.some((b) => !b.endAt);
  const t = useTranslations("planning");
  const [tone, text]: [Tone, string] = active
    ? ["wait", `${active.workOrderCode} · ${vehicleTag(active)}`]
    : onBreak
      ? ["idle", t("onBreak")]
      : present
        ? ["idle", t("clockedInIdle")]
        : ["off", t("out")];
  return active ? (
    <Link href={`/ordenes/${active.workOrderId}`} className="w-fit transition-opacity hover:opacity-80">
      <DotBadge tone={tone} className="font-mono">
        {text}
      </DotBadge>
    </Link>
  ) : (
    <DotBadge tone={tone} className="w-fit">
      {text}
    </DotBadge>
  );
}

function WeekView({
  timeOff,
  monday,
  employees,
  sessions,
  timeZone,
  now,
  href,
}: {
  timeOff: TimeOffDto;
  monday: string;
  employees: EmployeeDto[];
  sessions: WorkSessionDto[];
  timeZone: string;
  now: Date;
  href: (fecha: string, vista?: "dia" | "semana") => string;
}) {
  const days = Array.from({ length: 7 }, (_, i) => addDays(monday, i));
  const today = dateInZone(now, timeZone);
  const span = (WEEK_TO - WEEK_FROM) * 60;
  const kind = useTranslations("enums.absenceKind");
  const closed = new Map(timeOff.holidays.map((h) => [h.date, h.name]));
  const t = useTranslations("planning");
  const locale = useLocale();
  const dayName = (d: string) => formatLongDate(d, locale, { weekday: "short", day: "numeric" });

  return (
    <div className="overflow-x-auto rounded-xl bg-card ring-1 ring-border">
      <table className="w-full min-w-[56rem] text-sm">
        <thead>
          <tr className="border-b">
            <th className="px-4 py-3 text-left font-normal text-muted-foreground">{t("employee")}</th>
            {days.map((d) => (
              <th key={d} className="px-2 py-3 text-left font-normal">
                <Link
                  href={href(d, "dia")}
                  className={`capitalize underline-offset-4 hover:underline ${d === today ? "font-medium text-signal" : "text-muted-foreground"}`}
                >
                  {dayName(d)}
                </Link>
              </th>
            ))}
            <th className="px-4 py-3 text-right font-normal text-muted-foreground">{t("week")}</th>
          </tr>
        </thead>
        <tbody>
          {employees.map((e) => {
            const own = sessions.filter((s) => s.employeeId === e.id);
            const counted = own.filter((s) => !leftOpen(s, timeZone, now));
            const forgotten = own.find((s) => leftOpen(s, timeZone, now));
            const forgottenOn = forgotten && dateInZone(new Date(forgotten.startedAt), timeZone);
            const total = counted.reduce((ms, s) => ms + overlapMs(s.startedAt, s.endedAt, new Date(zonedToUtc(`${monday}T00:00`, timeZone)), new Date(zonedToUtc(`${addDays(monday, 7)}T00:00`, timeZone)), now), 0);
            return (
              <tr key={e.id} className="border-b last:border-0">
                <td className="px-4 py-3 font-medium whitespace-nowrap">{e.name}</td>
                {days.map((d) => {
                  const start = Date.parse(zonedToUtc(`${d}T00:00`, timeZone));
                  const end = Date.parse(zonedToUtc(`${addDays(d, 1)}T00:00`, timeZone));
                  const worked = counted.reduce((ms, s) => ms + overlapMs(s.startedAt, s.endedAt, new Date(start), new Date(end), now), 0);
                  const away = absentOn(timeOff, e.id, d);
                  const pos = (iso: string | null) =>
                    Math.min(Math.max(((iso ? Date.parse(iso) : +now) - start) / 60_000 - WEEK_FROM * 60, 0), span) / span;
                  return (
                    <td key={d} className="px-2 py-3 align-top">
                      <div className="relative h-2 overflow-hidden rounded-full bg-muted" title={`${WEEK_FROM}:00–${WEEK_TO}:00`}>
                        {own
                          .filter((s) => Date.parse(s.startedAt) < end && (s.endedAt ? Date.parse(s.endedAt) : +now) > start)
                          .map((s) => (
                            <span
                              key={s.id}
                              className={`absolute inset-y-0 ${s.endedAt ? "bg-foreground/70" : s === forgotten ? "bg-signal" : "bg-info"}`}
                              style={{ left: `${pos(s.startedAt) * 100}%`, width: `max(2px, ${(pos(s.endedAt) - pos(s.startedAt)) * 100}%)` }}
                            />
                          ))}
                      </div>
                      <p className={`mt-1.5 text-xs tabular-nums ${worked ? "" : "text-muted-foreground"}`}>{worked ? formatDuration(worked) : away ? kind(away.kind ?? "OTHER") : (closed.get(d) ?? "—")}</p>
                      {d === forgottenOn && <p className="text-xs text-signal">{t("openShort")}</p>}
                    </td>
                  );
                })}
                <td className="px-4 py-3 text-right align-top font-medium tabular-nums">
                  {formatDuration(total)}
                  {forgottenOn && days.includes(forgottenOn) && <p className="text-xs font-normal text-signal">{t("openJob")}</p>}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
