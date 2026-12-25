import { PageTitle } from "@/components/page-title";
import { Suspense } from "react";
import { getLocale, getTranslations } from "next-intl/server";
import Link from "next/link";
import { PeriodNav } from "@/components/period-nav";
import {
  can,
  dateInZone,
  formatDuration,
  overlapMs,
  zonedToUtc,
  type AttendanceDto,
  type EmployeeDto,
  type Page,
  type ShiftDto,
  type TimeCorrectionDto,
  type WorkSessionDto,
} from "@motorops/shared";
import { ActionButton, CorrectionForm } from "@/components/actions";
import { CreateForm } from "@/components/create-form";
import { Forbidden } from "@/components/list-page";
import { numberFormat } from "@/lib/current-locale";
import { apiGet, getMe } from "@/lib/api.server";
import { addDays, shiftMonth, formatDateTime, formatLongDate, formatTime } from "@/lib/format";
import { Plate } from "@/components/plate";
import { QuerySelect } from "@/components/url-filters";
import { loadParams, serialize } from "@/lib/search-params";
import { DataTable } from "@/components/data-table";
import { ExportLink } from "@/components/export-link";
import { exportHref } from "@/lib/exports";
import { SectionHead, SectionTitle } from "@/components/section";
import { pageTitle } from "@/i18n/metadata";

export const generateMetadata = pageTitle("times");

export default async function TimesPage({ searchParams }: PageProps<"/tiempos">) {
  const t = await getTranslations("times");
  return (
    <section className="grid gap-6">
      <PageTitle>{t("title")}</PageTitle>
      <Suspense fallback={<p className="text-muted-foreground">{t("loading")}</p>}>
        <Times searchParams={searchParams} />
      </Suspense>
    </section>
  );
}

async function Times({ searchParams }: Pick<PageProps<"/tiempos">, "searchParams">) {
  const { fecha, trabajador } = await loadParams.times(searchParams);
  const me = await getMe();
  const t = await getTranslations("times");
  if (!can(me, "time.viewAll")) return <Forbidden what="times" />;
  const [locale, closing] = await Promise.all([getLocale(), getTranslations("enums.closingReason")]);

  const timeZone = me.organization.timezone;
  const now = new Date();
  const today = dateInZone(now, timeZone);
  const date = fecha ?? today;
  const month = date.slice(0, 7);
  const from = zonedToUtc(`${date}T00:00`, timeZone);
  const to = zonedToUtc(`${addDays(date, 1)}T00:00`, timeZone);

  const employees = (await apiGet<Page<EmployeeDto>>("/employees?pageSize=100")).items.filter((e) => e.active);
  const employeeId = employees.some((e) => e.id === trabajador) ? trabajador! : employees[0]?.id;
  if (!employeeId) return <p className="text-muted-foreground">{t("noEmployees")}</p>;

  const q = new URLSearchParams({ from, to, employeeId });
  const [shifts, attendance, sessions, corrections] = await Promise.all([
    apiGet<ShiftDto[]>(`/shifts?${q}`),
    apiGet<AttendanceDto[]>(`/attendance?${q}`),
    apiGet<WorkSessionDto[]>(`/work-sessions?${q}`),
    apiGet<TimeCorrectionDto[]>(`/time-corrections?${new URLSearchParams({ from, to })}`),
  ]);

  // Everything trimmed to the workshop's day: a session crossing midnight splits its real duration.
  const presence = attendance.reduce(
    (sum, a) => sum + overlapMs(a.clockIn, a.clockOut, from, to, now) - a.breaks.reduce((b, br) => b + overlapMs(br.startAt, br.endAt, from, to, now), 0),
    0,
  );
  const worked = sessions.reduce((sum, s) => sum + overlapMs(s.startedAt, s.endedAt, from, to, now), 0);
  const correct = can(me, "time.correct");
  const pct = numberFormat({ style: "percent", maximumFractionDigits: 2 });
  const link = (d: string) => serialize.times("/tiempos", { fecha: d, trabajador: employeeId });
  const ownIds = new Set([...attendance.map((a) => a.id), ...sessions.map((s) => s.id)]);

  return (
    <>
      <div className="flex flex-wrap items-end gap-2">
        <QuerySelect param="trabajador" label={t("employee")} defaultValue={employeeId} options={employees.map((e) => ({ value: e.id, label: `${e.name} (${e.code})` }))} />
      </div>
      <PeriodNav
        label={formatLongDate(date, locale)}
        value={date}
        prev={link(addDays(date, -1))}
        next={link(addDays(date, 1))}
        prevLabel={t("prevDay")}
        nextLabel={t("nextDay")}
        current={{ value: today, href: link(today), label: t("today") }}
      />

      <dl className="grid max-w-3xl grid-cols-2 gap-4 sm:grid-cols-4">
        {[
          [t("plannedShift"), shifts.length ? shifts.map((s) => `${formatTime(s.startAt, timeZone)}–${formatTime(s.endAt, timeZone)}`).join(", ") : "—"],
          [t("presence"), formatDuration(presence)],
          [t("worked"), formatDuration(worked)],
          [t("ratio"), presence > 0 ? pct.format(worked / presence) : "—"],
        ].map(([label, value]) => (
          <div key={label} className="rounded-xl bg-card p-4 ring-1 ring-border">
            <dt className="text-sm text-muted-foreground">{label}</dt>
            <dd className="text-lg font-medium tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      <p className="text-sm text-muted-foreground">
        {t("legend")}
      </p>

      <div className="grid gap-3">
        <SectionHead title={t("attendance")}>
          <div className="flex flex-wrap gap-2">
          <ExportLink label={t("exportMonth")} href={exportHref("attendance", new URLSearchParams({ from: zonedToUtc(`${month}-01T00:00`, timeZone), to: zonedToUtc(`${shiftMonth(month, 1)}-01T00:00`, timeZone) }))} />
          {correct && (
            <CreateForm
              endpoint="/attendance"
              schema="addAttendance"
              extra={{ employeeId }}
              timeZone={timeZone}
              title={t("newAttendance")}
              openLabel={t("addAttendance")}
              openVariant="outline"
              successText={t("attendanceAdded")}
              fields={[
                { name: "clockIn", label: t("clockIn"), type: "datetime-local", required: true, defaultValue: `${date}T08:00` },
                { name: "clockOut", label: t("clockOut"), type: "datetime-local", required: true, defaultValue: `${date}T17:00` },
                { name: "breakStart", label: t("breakStart"), type: "datetime-local", hint: t("breakHint") },
                { name: "breakEnd", label: t("breakEnd"), type: "datetime-local" },
                { name: "reason", label: t("reason"), required: true, hint: t("reasonHint") },
              ]}
            />
          )}
          </div>
        </SectionHead>
        {attendance.length === 0 ? (
          <p className="text-muted-foreground">{t("noAttendance")}</p>
        ) : (
          <ul className="grid gap-2 text-sm">
            {attendance.map((a) => (
              <li key={a.id} className="grid gap-2 rounded-lg border px-3 py-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="tabular-nums">
                    {t("inOut", { in: formatDateTime(a.clockIn, timeZone), out: a.clockOut ? formatDateTime(a.clockOut, timeZone) : t("notClockedOut") })}
                    {a.source === "MANUAL" && <span className="text-muted-foreground"> · {t("corrected")}</span>}
                    {a.breaks.length > 0 && (
                      <span className="text-muted-foreground">
                        {" "}
                        · {t("breaks")}{" "}
                        {a.breaks.map((b) => `${formatTime(b.startAt, timeZone)}–${b.endAt ? formatTime(b.endAt, timeZone) : "…"}`).join(", ")}
                      </span>
                    )}
                  </span>
                  {correct && (
                    <CorrectionForm
                      path={`/attendance/${a.id}`}
                      startField="clockIn"
                      endField="clockOut"
                      start={a.clockIn}
                      end={a.clockOut}
                      timeZone={timeZone}
                      label={t("correctAttendance")}
                    />
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="grid gap-3">
        <SectionHead title={t("sessions")}>
          {correct && (
            <CreateForm
              endpoint="/work-sessions"
              schema="addSession"
              extra={{ employeeId }}
              timeZone={timeZone}
              title={t("newSession")}
              openLabel={t("addSession")}
              openVariant="outline"
              successText={t("sessionAdded")}
              fields={[
                { name: "workOrderId", label: t("workOrder"), type: "picker", picker: "workOrder", required: true },
                { name: "startedAt", label: t("start"), type: "datetime-local", required: true, defaultValue: `${date}T09:00` },
                { name: "endedAt", label: t("end"), type: "datetime-local", required: true, defaultValue: `${date}T10:00` },
                { name: "reason", label: t("reason"), required: true, hint: t("reasonHint") },
              ]}
            />
          )}
        </SectionHead>
        <DataTable
          rows={sessions}
          rowKey={(s) => s.id}
          empty={t("noSessions")}
          columns={[
            {
              header: t("schedule"),
              className: "tabular-nums",
              cell: (s) => `${formatDateTime(s.startedAt, timeZone)} – ${s.endedAt ? formatTime(s.endedAt, timeZone) : t("inProgress")}`,
            },
            {
              header: t("workOrder"),
              cell: (s) => (
                <>
                  <Link href={`/ordenes/${s.workOrderId}`} className="font-mono underline-offset-4 hover:underline">
                    {s.workOrderCode}
                  </Link>{" "}
                  <Plate plate={s.plate} serial={s.serial} />
                </>
              ),
            },
            { header: t("task"), className: "whitespace-normal", cell: (s) => s.taskDescription },
            { header: t("duration"), kind: "number", cell: (s) => formatDuration((s.endedAt ? Date.parse(s.endedAt) : now.getTime()) - Date.parse(s.startedAt)) },
            { header: t("closing"), cell: (s) => s.closingReason && closing(s.closingReason) },
            {
              header: t("correct"),
              kind: "actions",
              show: correct,
              className: "whitespace-normal",
              cell: (s) => (
                <CorrectionForm path={`/work-sessions/${s.id}`} startField="startedAt" endField="endedAt" start={s.startedAt} end={s.endedAt} timeZone={timeZone} label={t("correctSession")} />
              ),
            },
          ]}
        />
      </div>

      {can(me, "shifts.manage") && (
        <div className="grid gap-3">
          <SectionTitle>{t("shifts")}</SectionTitle>
          {shifts.length > 0 && (
            <ul className="grid gap-2 text-sm">
              {shifts.map((s) => (
                <li key={s.id} className="flex flex-wrap items-center gap-3">
                  <span className="tabular-nums">
                    {formatDateTime(s.startAt, timeZone)} – {formatTime(s.endAt, timeZone)} · {t("plannedBreak", { n: s.plannedBreakMinutes })}
                  </span>
                  <ActionButton method="DELETE" path={`/shifts/${s.id}`} label={t("remove")} danger confirmText={t("removeShiftConfirm")} />
                </li>
              ))}
            </ul>
          )}
          <CreateForm
            endpoint="/shifts" schema="createShift"
            extra={{ employeeId }}
            timeZone={timeZone}
            title={t("newShift")}
            openLabel={t("planShift")}
            successText={t("shiftSaved")}
            fields={[
              { name: "startAt", label: t("start"), type: "datetime-local", required: true, defaultValue: `${date}T08:00` },
              { name: "endAt", label: t("end"), type: "datetime-local", required: true, defaultValue: `${date}T17:00` },
              { name: "plannedBreakMinutes", label: t("plannedBreakMinutes"), type: "number", inputMode: "numeric", defaultValue: "60" },
            ]}
          />
        </div>
      )}

      {corrections.length > 0 && (
        <div className="grid gap-3">
          <SectionTitle>{t("corrections")}</SectionTitle>
          <ul className="grid gap-2 text-sm">
            {corrections.map((c) => (
              <li key={c.id} className="grid gap-0.5 border-l-2 pl-3">
                <span>
                  {c.resourceType === "Attendance" ? t("attendanceOne") : t("sessionOne")}: {c.before ? describe(c.before, timeZone, t("open")) : t("added")} → {describe(c.after, timeZone, t("open"))}
                  {!ownIds.has(c.resourceId) && <span className="text-muted-foreground"> ({t("otherEmployee")})</span>}
                </span>
                <span className="text-muted-foreground">
                  {formatDateTime(c.at, timeZone)} · {c.actorName} · {c.reason}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  );
}

function describe(values: Record<string, string | null>, timeZone: string, open: string) {
  // jsonb does not keep the order of keys: they are read by name.
  const start = values.startedAt ?? values.clockIn;
  const end = values.endedAt ?? values.clockOut;
  return `${start ? formatDateTime(start, timeZone) : "—"}–${end ? formatTime(end, timeZone) : open}`;
}
