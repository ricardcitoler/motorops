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

const HOUR = 56; // px per hour in the day view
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

function DayView({
  timeOff,
  date,
  employees,
  attendance,
  sessions,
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
  // ponytail: minutes since midnight on a continuous clock; on the day the clocks change, blocks are shifted by an hour.
  const minute = (iso: string | null) => (Math.min(Math.max(iso ? Date.parse(iso) : +now, dayStart), dayEnd) - dayStart) / 60_000;
  const marks = [...attendance.flatMap((a) => [a.clockIn, a.clockOut]), ...sessions.flatMap((s) => [s.startedAt, s.endedAt]), ...(live ? [now.toISOString()] : [])]
    .filter((x): x is string => !!x)
    .map(minute);
  const from = Math.min(7, ...marks.map((m) => Math.floor(m / 60)));
  const to = Math.max(19, ...marks.map((m) => Math.ceil(m / 60)));
  const y = (iso: string | null) => ((minute(iso) - from * 60) / 60) * HOUR;
  const height = (to - from) * HOUR;
  const hours = Array.from({ length: to - from }, (_, i) => from + i);
  const nowY = live ? y(null) : null;
  const t = useTranslations("planning");
  const lines = { backgroundImage: `repeating-linear-gradient(to bottom, var(--border) 0 1px, transparent 1px ${HOUR}px)` };

  return (
    <div className="overflow-x-auto rounded-xl bg-card ring-1 ring-border">
      <div className="grid min-w-fit" style={{ gridTemplateColumns: `3.5rem repeat(${employees.length}, minmax(11rem, 1fr))` }}>
        <div className="sticky left-0 z-20 border-b bg-card" />
        {employees.map((e) => {
          const own = sessions.filter((s) => s.employeeId === e.id);
          const worked = own.reduce((ms, s) => ms + overlapMs(s.startedAt, s.endedAt, new Date(dayStart), new Date(dayEnd), now), 0);
          return (
            <div key={e.id} className="grid content-start gap-1.5 border-b border-l px-3 py-3">
              <p className="truncate font-medium">{e.name}</p>
              {absentOn(timeOff, e.id, date) && !attendance.some((a) => a.employeeId === e.id) ? <Away absence={absentOn(timeOff, e.id, date)!} /> : live ? <NowStatus employee={e} attendance={attendance} sessions={own} /> : null}
              <p className="text-xs text-muted-foreground tabular-nums">{t("worked", { time: formatDuration(worked) })}</p>
            </div>
          );
        })}

        <div className="sticky left-0 z-20 bg-card" style={{ height }}>
          {hours.map((h) => (
            <span key={h} className="absolute right-2 -translate-y-1/2 font-mono text-[11px] text-muted-foreground tabular-nums" style={{ top: (h - from) * HOUR }}>
              {h > from ? `${String(h).padStart(2, "0")}:00` : ""}
            </span>
          ))}
        </div>
        {employees.map((e) => (
          <div key={e.id} className="relative border-l" style={{ height, ...lines }}>
            {attendance
              .filter((a) => a.employeeId === e.id)
              .map((a) => (
                <div key={a.id}>
                  {/* Attendance: from clock-in to clock-out (or until now). */}
                  <div className="absolute inset-x-0 bg-muted/70" style={{ top: y(a.clockIn), height: Math.max(y(a.clockOut) - y(a.clockIn), 2) }} />
                  {a.breaks.map((b) => (
                    <div
                      key={b.id}
                      title={t("break", { time: `${formatTime(b.startAt, timeZone)}${b.endAt ? `–${formatTime(b.endAt, timeZone)}` : ""}` })}
                      className="absolute inset-x-0 bg-card/80 bg-[repeating-linear-gradient(135deg,var(--border)_0_1px,transparent_1px_6px)]"
                      style={{ top: y(b.startAt), height: Math.max(y(b.endAt) - y(b.startAt), 2) }}
                    />
                  ))}
                </div>
              ))}
            {sessions
              .filter((s) => s.employeeId === e.id)
              .map((s) => {
                const active = !s.endedAt;
                const h = Math.max(y(s.endedAt) - y(s.startedAt), 20);
                return (
                  <Link
                    key={s.id}
                    href={`/ordenes/${s.workOrderId}`}
                    title={`${s.workOrderCode} · ${vehicleTag(s)}${s.taskDescription ? ` · ${s.taskDescription}` : ""} · ${formatTime(s.startedAt, timeZone)}–${s.endedAt ? formatTime(s.endedAt, timeZone) : t("now")}`}
                    className={`absolute inset-x-1.5 z-10 overflow-hidden rounded-md px-2 py-1 text-xs leading-4 ring-1 transition-colors ${
                      active ? "bg-info-soft text-info ring-info/50 hover:bg-info-soft/70" : "bg-card shadow-xs ring-border hover:bg-muted"
                    }`}
                    style={{ top: y(s.startedAt), height: h }}
                  >
                    <span className="flex items-baseline justify-between gap-2">
                      <span className="font-mono font-medium">{vehicleTag(s)}</span>
                      <span className={`font-mono text-[11px] ${active ? "" : "text-muted-foreground"}`}>{s.workOrderCode}</span>
                    </span>
                    {h >= 36 && <span className="block truncate">{s.taskDescription ?? t("noTask")}</span>}
                    {h >= 52 && (
                      <span className={`block tabular-nums ${active ? "" : "text-muted-foreground"}`}>
                        {formatTime(s.startedAt, timeZone)}–{s.endedAt ? formatTime(s.endedAt, timeZone) : t("now")}
                      </span>
                    )}
                  </Link>
                );
              })}
            {nowY !== null && <div aria-hidden className="absolute inset-x-0 z-10 h-0.5 bg-signal" style={{ top: nowY }} />}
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
            const total = own.reduce((ms, s) => ms + overlapMs(s.startedAt, s.endedAt, new Date(zonedToUtc(`${monday}T00:00`, timeZone)), new Date(zonedToUtc(`${addDays(monday, 7)}T00:00`, timeZone)), now), 0);
            return (
              <tr key={e.id} className="border-b last:border-0">
                <td className="px-4 py-3 font-medium whitespace-nowrap">{e.name}</td>
                {days.map((d) => {
                  const start = Date.parse(zonedToUtc(`${d}T00:00`, timeZone));
                  const end = Date.parse(zonedToUtc(`${addDays(d, 1)}T00:00`, timeZone));
                  const worked = own.reduce((ms, s) => ms + overlapMs(s.startedAt, s.endedAt, new Date(start), new Date(end), now), 0);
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
                              className={`absolute inset-y-0 ${s.endedAt ? "bg-foreground/70" : "bg-info"}`}
                              style={{ left: `${pos(s.startedAt) * 100}%`, width: `max(2px, ${(pos(s.endedAt) - pos(s.startedAt)) * 100}%)` }}
                            />
                          ))}
                      </div>
                      <p className={`mt-1.5 text-xs tabular-nums ${worked ? "" : "text-muted-foreground"}`}>{worked ? formatDuration(worked) : away ? kind(away.kind ?? "OTHER") : (closed.get(d) ?? "—")}</p>
                    </td>
                  );
                })}
                <td className="px-4 py-3 text-right align-top font-medium tabular-nums">{formatDuration(total)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
