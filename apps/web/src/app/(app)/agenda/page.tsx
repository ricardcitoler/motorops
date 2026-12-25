import { Segmented } from "@/components/segmented";
import { PageTitle } from "@/components/page-title";
import { Suspense } from "react";
import { getLocale, getTranslations } from "next-intl/server";
import Link from "next/link";
import { PeriodNav } from "@/components/period-nav";
import { can, dateInZone, zonedToUtc, type AgendaEmployeeDto, type AppointmentDto, type CalendarEventDto, type GoogleCalendarDto, type InterventionDto, type LiftDto, type Page, vehicleTag } from "@motorops/shared";
import { ActionButton } from "@/components/actions";
import { CreateForm } from "@/components/create-form";
import { Forbidden } from "@/components/list-page";
import { DotBadge } from "@/components/dot-badge";
import { apiGet, getMe } from "@/lib/api.server";
import { addDays, formatDateTime, formatLongDate, formatTime, mondayOf } from "@/lib/format";
import { Plate } from "@/components/plate";
import { loadParams, serialize } from "@/lib/search-params";
import { GoogleCalendarPanel } from "@/components/google-calendar";
import { RowMenu } from "@/components/row-menu";
import { appointmentFields, eventFields } from "@/lib/entity-fields";
import { DataTable } from "@/components/data-table";
import { SectionTitle } from "@/components/section";
import { getTimeOff, TimeOffNotice } from "@/components/time-off";
import { BookingRequests } from "./_requests";
import { AddLift, WeekAgenda, type Grouping } from "./_week";
import { pageTitle } from "@/i18n/metadata";

export const generateMetadata = pageTitle("agenda");

export default async function AgendaPage({ searchParams }: PageProps<"/agenda">) {
  const t = await getTranslations("agenda");
  return (
    <section className="grid grid-cols-1 gap-6">
      <PageTitle>{t("title")}</PageTitle>
      <Suspense fallback={<p className="text-muted-foreground">{t("loading")}</p>}>
        <Agenda searchParams={searchParams} />
      </Suspense>
    </section>
  );
}

async function Agenda({ searchParams }: Pick<PageProps<"/agenda">, "searchParams">) {
  const { fecha, vista, por, google: result } = await loadParams.day(searchParams);
  const me = await getMe();
  const t = await getTranslations("agenda");
  if (!can(me, "appointments.view")) return <Forbidden what="agenda" />;
  const [locale, status] = await Promise.all([getLocale(), getTranslations("enums.appointmentStatus")]);

  const timeZone = me.organization.timezone;
  const today = dateInZone(new Date(), timeZone);
  const date = fecha ?? today;
  const week = vista === "semana";
  const monday = mondayOf(date);
  const first = week ? monday : date;
  const range = new URLSearchParams({
    from: zonedToUtc(`${first}T00:00`, timeZone),
    to: zonedToUtc(`${addDays(first, week ? 7 : 1)}T00:00`, timeZone),
  });
  const canManage = can(me, "appointments.manage");
  const timeOff = getTimeOff(first, addDays(first, week ? 6 : 0));
  const href = (day: string, v = vista, by: Grouping = por) => serialize.day("/agenda", { fecha: day, vista: v, por: by });
  const toolbar = (
    <>
    {canManage && <BookingRequests timeZone={timeZone} />}
    <div className="flex flex-wrap items-center justify-between gap-4">
      <PeriodNav
        label={week ? t("weekOf", { date: formatLongDate(monday, locale, { day: "numeric", month: "long", year: "numeric" }) }) : formatLongDate(date, locale)}
        value={date}
        week={week}
        prev={href(addDays(date, week ? -7 : -1))}
        next={href(addDays(date, week ? 7 : 1))}
        prevLabel={t(week ? "prevWeek" : "prevDay")}
        nextLabel={t(week ? "nextWeek" : "nextDay")}
        current={{ value: today, href: href(today), label: t(week ? "thisWeek" : "today") }}
      />
      <div className="flex flex-wrap gap-3">
        {week && (
          <Segmented
            label={t("groupBy")}
            options={[
              { href: href(date, vista, "elevador"), label: t("byLift"), active: por === "elevador" },
              { href: href(date, vista, "mecanico"), label: t("byMechanic"), active: por === "mecanico" },
            ]}
          />
        )}
        <Segmented
          label={t("view")}
          options={[
            { href: href(date, "dia"), label: t("day"), active: !week },
            { href: href(date, "semana"), label: t("week"), active: week },
          ]}
        />
      </div>
    </div>
    <TimeOffNotice timeOff={await timeOff} single={!week} />
    </>
  );
  const addAppointment = (
    <CreateForm endpoint="/appointments" schema="createAppointment" timeZone={timeZone} title={t("newAppointment")} openLabel={t("newAppointment")} successText={t("created")} fields={appointmentFields(t, timeZone)} />
  );

  if (week) {
    // ponytail: up to 100 lifts and 100 employees; no workshop goes beyond that.
    const [appointments, lifts, employees] = await Promise.all([
      apiGet<AppointmentDto[]>(`/appointments?${range}`),
      por === "elevador" ? apiGet<Page<LiftDto>>("/lifts?pageSize=100") : null,
      por === "mecanico" ? apiGet<Page<AgendaEmployeeDto>>("/agenda-employees?active=true&pageSize=100") : null,
    ]);
    return (
      <>
        {toolbar}
        {canManage && (
          <div className="flex flex-wrap items-start gap-3">
            {addAppointment}
            {por === "elevador" && <AddLift />}
          </div>
        )}
        <WeekAgenda
          monday={monday}
          today={today}
          by={por}
          appointments={appointments}
          lifts={lifts?.items ?? []}
          employees={employees?.items ?? []}
          timeZone={timeZone}
          canManage={canManage}
          dayHref={(d) => href(d, "dia")}
        />
      </>
    );
  }

  const [appointments, events, google, services] = await Promise.all([
    apiGet<AppointmentDto[]>(`/appointments?${range}`),
    apiGet<CalendarEventDto[]>(`/calendar-events?${range}`),
    apiGet<GoogleCalendarDto>("/google-calendar"),
    // Machinery maintenance planned for that day: the workshop sees it next to the appointments.
    can(me, "fleet.view") ? apiGet<Page<InterventionDto>>(`/fleet/interventions?${new URLSearchParams({ plannedOn: date, open: "true", pageSize: "50" })}`) : null,
  ]);
  const [ti, status_] = await Promise.all([getTranslations("interventions"), getTranslations("enums.interventionStatus")]);
  // An event of several days also shows the date.
  const sameDay = (e: CalendarEventDto) => dateInZone(new Date(e.startAt), timeZone) === dateInZone(new Date(e.endAt), timeZone);
  const canOpen = can(me, "workOrders.create");

  return (
    <>
      {toolbar}
      {canManage && (
        <div className="flex flex-wrap items-start gap-3">
          {addAppointment}
          <CreateForm
            endpoint="/calendar-events"
            schema="createCalendarEvent"
            timeZone={timeZone}
            title={t("newEvent")}
            openLabel={t("newEvent")}
            openVariant="outline"
            successText={t("eventCreated")}
            fields={eventFields(t, timeZone, date)}
          />
        </div>
      )}
      <DataTable
        rows={appointments}
        rowKey={(a) => a.id}
        empty={t("empty")}
        columns={[
          { header: t("time"), className: "tabular-nums", cell: (a) => `${formatTime(a.startAt, timeZone)}–${formatTime(a.endAt, timeZone)}` },
          {
            header: t("vehicle"),
            cell: (a) => (
              <span className="flex items-center gap-2">
                <Link href={`/vehiculos/${a.vehicleId}`} className="rounded-[4px] transition-opacity hover:opacity-80">
                  <Plate plate={a.plate} serial={a.serial} />
                </Link>
                <span className="text-muted-foreground">{a.vehicleLabel}</span>
              </span>
            ),
          },
          { header: t("customer"), className: "whitespace-normal", cell: (a) => a.customerName },
          {
            header: t("reason"),
            className: "whitespace-normal",
            cell: (a) => (
              <>
                {a.reason}
                {a.description && <span className="block whitespace-pre-line text-muted-foreground">{a.description}</span>}
              </>
            ),
          },
          {
            header: t("lift"),
            cell: (a) =>
              (a.liftName || a.employeeName) && (
                <>
                  {a.liftName}
                  {a.employeeName && <span className="block text-muted-foreground">{a.employeeName}</span>}
                </>
              ),
          },
          {
            header: t("status"),
            cell: (a) => (
              <DotBadge tone={a.status === "SCHEDULED" ? "idle" : a.status === "ARRIVED" ? "done" : a.status === "NO_SHOW" ? "wait" : "off"}>{status(a.status)}</DotBadge>
            ),
          },
          {
            header: t("actions"),
            kind: "actions",
            cell: (a) => (
              <div className="flex items-center justify-end gap-2">
                {a.workOrderId && (
                  <Link href={`/ordenes/${a.workOrderId}`} className="text-sm underline-offset-4 hover:underline">
                    {t("viewWorkOrder")}
                  </Link>
                )}
                {a.status === "SCHEDULED" && canOpen && (
                  <ActionButton
                    method="POST"
                    path="/work-orders"
                    body={{ vehicleId: a.vehicleId, appointmentId: a.id, complaint: a.reason }}
                    label={t("checkIn")}
                    icon="checkin"
                    variant="default"
                    redirectTo="/ordenes/{id}"
                  />
                )}
                {a.status === "SCHEDULED" && canManage && (
                  <RowMenu label={vehicleTag(a)}>
                    <CreateForm
                      method="PATCH"
                      endpoint={`/appointments/${a.id}`}
                      schema="updateAppointment"
                      timeZone={timeZone}
                      title={t("change", { plate: vehicleTag(a) })}
                      openLabel={t("changeShort")}
                      openVariant="outline"
                      successText={t("changed")}
                      fields={appointmentFields(t, timeZone, a)}
                    />
                    <ActionButton method="PATCH" path={`/appointments/${a.id}`} body={{ status: "NO_SHOW" }} label={t("noShow")} confirmText={t("noShowConfirm", { plate: vehicleTag(a) })} />
                    <ActionButton method="PATCH" path={`/appointments/${a.id}`} body={{ status: "CANCELLED" }} label={t("cancel")} danger confirmText={t("cancelConfirm", { plate: vehicleTag(a) })} />
                  </RowMenu>
                )}
              </div>
            ),
          },
        ]}
      />
      <div className="grid gap-3">
        <SectionTitle>{t("events")}</SectionTitle>
        <DataTable
          rows={events}
          rowKey={(e) => e.id}
          label={t("events")}
          empty={t("noEvents")}
          columns={[
            { header: t("time"), className: "tabular-nums", cell: (e) => (sameDay(e) ? `${formatTime(e.startAt, timeZone)}–${formatTime(e.endAt, timeZone)}` : `${formatDateTime(e.startAt, timeZone)} – ${formatDateTime(e.endAt, timeZone)}`) },
            {
              header: t("eventTitle"),
              className: "whitespace-normal",
              cell: (e) => (
                <>
                  {e.title}
                  {e.description && <span className="block whitespace-pre-line text-muted-foreground">{e.description}</span>}
                </>
              ),
            },
            { header: t("location"), cell: (e) => e.location },
            { header: t("createdBy"), cell: (e) => e.createdByName },
            {
              header: t("actions"),
              kind: "actions",
              show: canManage,
              cell: (e) => (
                <RowMenu label={e.title}>
                  <CreateForm
                    method="PATCH"
                    endpoint={`/calendar-events/${e.id}`}
                    schema="updateCalendarEvent"
                    timeZone={timeZone}
                    title={t("editEvent")}
                    openLabel={t("changeShort")}
                    openVariant="outline"
                    successText={t("eventUpdated")}
                    fields={eventFields(t, timeZone, date, e)}
                  />
                  <ActionButton method="DELETE" path={`/calendar-events/${e.id}`} label={t("deleteEvent")} danger confirmText={t("deleteEventConfirm", { title: e.title })} successText={t("eventDeleted")} />
                </RowMenu>
              ),
            },
          ]}
        />
      </div>
      {services && (
        <div className="grid gap-3">
          <SectionTitle>{ti("agendaTitle")}</SectionTitle>
          <DataTable
            rows={services.items}
            rowKey={(i) => i.id}
            empty={ti("agendaEmpty")}
            columns={[
              {
                header: ti("title"),
                cell: (i) => (
                  <Link href={`/flota/intervenciones/${i.id}`} className="font-mono underline-offset-4 hover:underline">
                    {i.machineCode}
                  </Link>
                ),
              },
              { header: t("vehicle"), cell: (i) => i.machineName },
              { header: ti("fault"), cell: (i) => i.fault },
              {
                header: t("status"),
                cell: (i) => <DotBadge tone={i.overdue ? "error" : i.status === "IN_PROGRESS" ? "busy" : "idle"}>{i.overdue ? ti("overdue") : status_(i.status)}</DotBadge>,
              },
            ]}
          />
        </div>
      )}
      <GoogleCalendarPanel google={google} lastSync={google.link?.lastSyncAt ? formatDateTime(google.link.lastSyncAt, timeZone) : null} result={result} showMaintenance={!!services} />
    </>
  );
}

