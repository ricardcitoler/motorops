import { Suspense } from "react";
import { getTranslations } from "next-intl/server";
import { can, dateInZone, workingDays, type AbsenceDto, type EmployeeDto, type Page } from "@motorops/shared";
import { ActionButton } from "@/components/actions";
import { CreateForm } from "@/components/create-form";
import { DataTable } from "@/components/data-table";
import { DotBadge } from "@/components/dot-badge";
import { ExportLink } from "@/components/export-link";
import { Forbidden } from "@/components/list-page";
import { PageTitle } from "@/components/page-title";
import { Panel, SectionHead } from "@/components/section";
import { Segmented } from "@/components/segmented";
import { ABSENCE_TONE, absenceFields, formatDays, getTimeOff } from "@/components/time-off";
import { pageTitle } from "@/i18n/metadata";
import { apiGet, getMe } from "@/lib/api.server";
import { exportHref } from "@/lib/exports";
import { formatDay } from "@/lib/format";
import { loadParams, serialize } from "@/lib/search-params";

export const generateMetadata = pageTitle("timeOff");

export default async function TimeOffPage({ searchParams }: PageProps<"/ausencias">) {
  const t = await getTranslations("timeOff");
  return (
    <section className="grid grid-cols-1 gap-6">
      <PageTitle>{t("title")}</PageTitle>
      <Suspense fallback={<p className="text-muted-foreground">{t("loading")}</p>}>
        <TimeOff searchParams={searchParams} />
      </Suspense>
    </section>
  );
}

async function TimeOff({ searchParams }: Pick<PageProps<"/ausencias">, "searchParams">) {
  const { ano } = await loadParams.timeOff(searchParams);
  const [me, t, kind, status] = await Promise.all([getMe(), getTranslations("timeOff"), getTranslations("enums.absenceKind"), getTranslations("enums.absenceStatus")]);
  if (!can(me, "time.viewAll")) return <Forbidden what="timeOff" />;
  const thisYear = Number(dateInZone(new Date(), me.organization.timezone).slice(0, 4));
  const year = ano && ano >= 2020 && ano <= 2100 ? ano : thisYear;
  const [from, to] = [`${year}-01-01`, `${year}-12-31`];
  // What was requested and is unanswered is always shown, even if it is for next year and this one is on screen.
  const [first, last] = [`${Math.min(year, thisYear)}-01-01`, `${Math.max(year, thisYear + 1)}-12-31`];
  const [timeOff, employees] = await Promise.all([
    getTimeOff(first, last),
    // ponytail: up to 100 employees; no workshop goes beyond that.
    can(me, "employees.view") ? apiGet<Page<EmployeeDto>>("/employees?pageSize=100").then((p) => p.items.filter((e) => e.active)) : [],
  ]);
  const manage = can(me, "shifts.manage");
  const closed = new Set(timeOff.holidays.map((h) => h.date));
  const holidays = timeOff.holidays.filter((h) => h.date >= from && h.date <= to);
  const absences = timeOff.absences.filter((a) => a.startDate <= to && a.endDate >= from);
  const allDays = (a: AbsenceDto) => workingDays(a.startDate, a.endDate, closed);
  // Holidays crossing the end of the year count their share in each year.
  const days = (a: AbsenceDto) => workingDays(a.startDate < from ? from : a.startDate, a.endDate > to ? to : a.endDate, closed);
  const requests = timeOff.absences.filter((a) => a.status === "REQUESTED");
  const others = (a: AbsenceDto) => timeOff.absences.filter((b) => b.status === "APPROVED" && b.employeeId !== a.employeeId && b.startDate <= a.endDate && b.endDate >= a.startDate);
  const used = (id: string) => absences.filter((a) => a.employeeId === id && a.kind === "VACATION" && a.status === "APPROVED").reduce((sum, a) => sum + days(a), 0);

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <Segmented label={t("year")} options={[thisYear - 1, thisYear, thisYear + 1].map((y) => ({ href: serialize.timeOff("/ausencias", { ano: y }), label: String(y), active: y === year }))} />
        <div className="flex flex-wrap gap-2">
          <ExportLink href={exportHref("absences", new URLSearchParams({ from, to }))} />
          {manage && (
            <CreateForm endpoint="/time-off/absences" schema="createAbsence" title={t("newAbsence")} openLabel={t("newAbsence")} successText={t("absenceAdded")} fields={absenceFields(t, kind, true)} />
          )}
        </div>
      </div>

      {requests.length > 0 && (
        <Panel title={t("requests")} count={requests.length}>
          <ul className="grid gap-3 text-sm">
            {requests.map((a) => {
              const overlap = others(a);
              return (
                <li key={a.id} className="flex flex-wrap items-center justify-between gap-3 border-t pt-3 first:border-0 first:pt-0">
                  <div className="grid gap-0.5">
                    <p>
                      <span className="font-medium">{a.employeeName}</span> · {a.kind && kind(a.kind)} · <span className="tabular-nums">{formatDays(a)}</span>{" "}
                      <span className="text-muted-foreground">({t("days", { n: allDays(a) })})</span>
                    </p>
                    {a.note && <p className="text-muted-foreground">{a.note}</p>}
                    <p className={overlap.length ? "text-signal" : "text-muted-foreground"}>
                      {overlap.length ? t("overlaps", { names: overlap.map((b) => `${b.employeeName} (${formatDays(b)})`).join(", ") }) : t("noOverlap")}
                    </p>
                  </div>
                  {manage && (
                    <div className="flex flex-wrap items-start gap-2">
                      <ActionButton method="POST" path={`/time-off/absences/${a.id}/approve`} label={t("approve")} variant="default" successText={t("approved")} />
                      <CreateForm
                        endpoint={`/time-off/absences/${a.id}/reject`}
                        schema="rejectAbsence"
                        title={t("rejectTitle", { name: a.employeeName })}
                        openLabel={t("reject")}
                        icon={false}
                        openVariant="outline"
                        submitLabel={t("reject")}
                        successText={t("rejected")}
                        fields={[{ name: "note", label: t("rejectNote"), wide: true }]}
                      />
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </Panel>
      )}

      <div className="grid gap-3">
        <SectionHead title={t("absences")} />
        <DataTable
          rows={absences.filter((a) => a.status !== "REQUESTED")}
          rowKey={(a) => a.id}
          label={t("absences")}
          empty={t("noAbsences")}
          columns={[
            { header: t("employee"), cell: (a) => a.employeeName },
            { header: t("kind"), cell: (a) => a.kind && kind(a.kind) },
            { header: t("dates"), className: "tabular-nums", cell: formatDays },
            { header: t("workingDays"), kind: "number", cell: days },
            { header: t("status"), cell: (a) => <DotBadge tone={ABSENCE_TONE[a.status]}>{status(a.status)}</DotBadge> },
            { header: t("note"), className: "whitespace-normal", cell: (a) => [a.note, a.decisionNote].filter(Boolean).join(" · ") },
            {
              header: t("actions"),
              kind: "actions",
              show: manage,
              cell: (a) => <ActionButton method="DELETE" path={`/time-off/absences/${a.id}`} label={t("remove")} danger confirmText={t("removeAbsenceConfirm", { name: a.employeeName, dates: formatDays(a) })} successText={t("absenceRemoved")} />,
            },
          ]}
        />
      </div>

      <div className="grid items-start gap-6 lg:grid-cols-2">
        <div className="grid gap-3">
          <SectionHead title={t("holidays")}>
            {manage && (
              <div className="flex flex-wrap gap-2">
                <ActionButton method="POST" path="/time-off/holidays/national" body={{ year }} label={t("addNational", { year })} confirmText={t("addNationalConfirm", { year })} successText={t("nationalAdded")} />
                <CreateForm
                  endpoint="/time-off/holidays"
                  schema="createHoliday"
                  title={t("newHoliday")}
                  openLabel={t("newHoliday")}
                  openVariant="outline"
                  successText={t("holidayAdded")}
                  fields={[
                    { name: "name", label: t("holidayName"), required: true, wide: true },
                    { name: "date", label: t("firstDay"), type: "date", required: true },
                    { name: "until", label: t("untilOptional"), type: "date", hint: t("untilHint") },
                  ]}
                />
              </div>
            )}
          </SectionHead>
          <p className="text-sm text-muted-foreground">{t("holidaysHint")}</p>
          <DataTable
            rows={holidays}
            rowKey={(h) => h.id}
            label={t("holidays")}
            empty={t("noHolidays")}
            columns={[
              { header: t("day"), className: "tabular-nums", cell: (h) => formatDay(h.date) },
              { header: t("holidayName"), className: "whitespace-normal", cell: (h) => h.name },
              {
                header: t("actions"),
                kind: "actions",
                show: manage,
                cell: (h) => <ActionButton method="DELETE" path={`/time-off/holidays/${h.id}`} label={t("remove")} danger confirmText={t("removeHolidayConfirm", { name: h.name, day: formatDay(h.date) })} successText={t("holidayRemoved")} />,
              },
            ]}
          />
        </div>
        {employees.length > 0 && (
          <div className="grid gap-3">
            <SectionHead title={t("used", { year })} />
            <p className="text-sm text-muted-foreground">{t("usedHint")}</p>
            <DataTable
              rows={employees}
              rowKey={(e) => e.id}
              label={t("used", { year })}
              columns={[
                { header: t("employee"), cell: (e) => e.name },
                { header: t("workingDays"), kind: "number", cell: (e) => used(e.id) },
              ]}
            />
          </div>
        )}
      </div>
    </>
  );
}
