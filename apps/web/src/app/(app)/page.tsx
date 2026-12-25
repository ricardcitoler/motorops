import { Suspense } from "react";
import { useTranslations } from "next-intl";
import { getLocale, getTranslations } from "next-intl/server";
import Link from "next/link";
import { TriangleAlert } from "lucide-react";
import { PeriodNav } from "@/components/period-nav";
import {
  can,
  CLOSED_WORK_ORDER_STATUSES,
  dateInZone,
  formatDuration,
  WORK_ORDER_STATUSES,
  type WorkOrderStatus,
  zonedToUtc,
  type BackupStatusDto,
  type OverviewDto,
  type WorkerUtilizationDto,
} from "@motorops/shared";
import { numberFormat } from "@/lib/current-locale";
import { apiGet, getMe } from "@/lib/api.server";
import { eur, formatLongDate, formatQty, shiftMonth } from "@/lib/format";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Plate } from "@/components/plate";
import { loadParams, serialize } from "@/lib/search-params";
import { DataTable } from "@/components/data-table";
import { ShowMore } from "@/components/show-more";
import { Panel, SectionHead, SectionTitle } from "@/components/section";
import { AutoRefresh } from "@/components/auto-refresh";
import { Today } from "./_today";
import { CreateForm } from "@/components/create-form";
import { ReceptionForm } from "@/components/reception-form";
import { STATUS_TONE } from "@/components/status-badge";
import { buttonVariants } from "@/components/ui/button";
import { appointmentFields, customerFields, workOrderFields } from "@/lib/entity-fields";
import { navItemOf } from "@/lib/nav";
import { pageTitle } from "@/i18n/metadata";

export const generateMetadata = pageTitle("home");

const pct = numberFormat({ style: "percent", maximumFractionDigits: 1 });
const ratio = (value: number | null) => (value === null ? "—" : pct.format(value));
const minutes = (m: number) => formatDuration(m * 60_000);

export default async function HomePage({ searchParams }: PageProps<"/">) {
  const t = await getTranslations("dashboard");
  return (
    <section className="grid gap-8">
      <Suspense fallback={<h1 className="text-[28px] leading-tight font-medium">{t("title")}</h1>}>
        <Dashboard searchParams={searchParams} />
      </Suspense>
    </section>
  );
}

async function Dashboard({ searchParams }: Pick<PageProps<"/">, "searchParams">) {
  const { mes } = await loadParams.dashboard(searchParams);
  const [me, t, locale] = await Promise.all([getMe(), getTranslations("dashboard"), getLocale()]);
  const timeZone = me.organization.timezone;
  const today = dateInZone(new Date(), timeZone);
  const current = today.slice(0, 7);
  const month = mes ?? current;
  const range = new URLSearchParams({
    from: zonedToUtc(`${month}-01T00:00`, timeZone),
    to: zonedToUtc(`${shiftMonth(month, 1)}-01T00:00`, timeZone),
  });
  const [overview, utilization] = await Promise.all([
    apiGet<OverviewDto>(`/reports/overview?${range}`),
    can(me, "time.viewAll") ? apiGet<WorkerUtilizationDto[]>(`/reports/worker-utilization?${range}`) : null,
  ]);
  const monthLabel = formatLongDate(`${month}-01`, locale, { month: "long", year: "numeric" });
  const open = overview.workOrdersByStatus.filter((r) => !CLOSED_WORK_ORDER_STATUSES.includes(r.status)).reduce((s, r) => s + r.count, 0);
  const ready = overview.workOrdersByStatus.find((r) => r.status === "COMPLETED")?.count ?? 0;
  const hasMonth = overview.billing || overview.time || utilization || overview.margins;

  return (
    <>
      <header className="grid gap-1">
        <p className="text-sm text-muted-foreground first-letter:uppercase">{formatLongDate(today, locale)}</p>
        <h1 className="text-[1.75rem] leading-tight font-semibold">{me.organization.name}</h1>
      </header>
      <AutoRefresh seconds={120} />

      {can(me, "settings.manage") && <BackupWarning />}
      <QuickActions />

      <div className="grid grid-cols-[repeat(auto-fit,minmax(11.5rem,1fr))] gap-3">
        <Stat label={!can(me, "workOrders.viewAll") ? t("myOpenWorkOrders") : t("openWorkOrders")} value={String(open)} detail={ready ? t("readyToo", { n: ready }) : undefined} href="/ordenes" />
        {overview.appointmentsToday !== null && <Stat label={t("appointmentsToday")} value={String(overview.appointmentsToday)} detail={overview.bookingRequests ? t("bookingRequests", { n: overview.bookingRequests }) : undefined} href="/agenda" />}
      </div>

      <Today />

      <div className={`grid gap-3 ${overview.lowStock ? "lg:grid-cols-[2fr_1fr]" : ""}`}>
        <WorkOrdersByStatus overview={overview} />
        {overview.lowStock && <LowStock items={overview.lowStock} />}
      </div>

      {hasMonth && (
        <SectionHead title={t("monthFigures")}>
          <PeriodNav
            label={monthLabel}
            value={month}
            prev={serialize.dashboard("/", { mes: shiftMonth(month, -1) })}
            next={serialize.dashboard("/", { mes: shiftMonth(month, 1) })}
            prevLabel={t("prevMonth")}
            nextLabel={t("nextMonth")}
            current={{ value: current, href: "/", label: t("currentMonth") }}
          />
        </SectionHead>
      )}
      {(overview.billing || overview.time) && <div className="grid grid-cols-[repeat(auto-fit,minmax(11.5rem,1fr))] gap-3">
        {overview.billing && (
          <>
            <Stat label={t("invoicedNet")} value={eur.format(Number(overview.billing.invoicedNet))} detail={t("invoiceCount", { n: overview.billing.invoiceCount })} href="/facturas" />
            <Stat
              label={t("outstanding")}
              value={eur.format(Number(overview.billing.outstanding))}
              detail={t("outstandingCount", { n: overview.billing.outstandingCount })}
              href="/facturas"
            />
          </>
        )}
        {overview.time && (
          <Stat
            label={t("ratio")}
            value={ratio(overview.time.ratio)}
            detail={t("workedOf", { worked: minutes(overview.time.workedMinutes), presence: minutes(overview.time.presenceMinutes) })}
            href="/tiempos"
          />
        )}
      </div>}

      {utilization && <Utilization rows={utilization} />}
      {overview.margins && <Margins rows={overview.margins} />}
    </>
  );
}

/** With backups installed: whether they have gone two days without succeeding or nobody has chosen where to keep them. */
async function BackupWarning() {
  const [status, t] = await Promise.all([apiGet<BackupStatusDto>("/organization/backups"), getTranslations("backups")]);
  const problem = status.late ? "warning" : status.installed && status.folder === null ? "noFolderWarning" : null;
  if (!problem) return null;
  return (
    <Alert variant="destructive">
      <TriangleAlert aria-hidden />
      <AlertDescription>
        {t(problem)}{" "}
        <Link href="/ajustes#copias" className="underline underline-offset-4">
          {t(status.late ? "see" : "choose")}
        </Link>
      </AlertDescription>
    </Alert>
  );
}

/** What is done most, one click from the home page. They are the same forms as on their screens. */
async function QuickActions() {
  const me = await getMe();
  const [t, agenda, workOrders, customers, priority] = await Promise.all([
    getTranslations("dashboard"),
    getTranslations("agenda"),
    getTranslations("workOrders"),
    getTranslations("customers"),
    getTranslations("enums.priority"),
  ]);
  const timeZone = me.organization.timezone;
  return (
    <section aria-label={t("quickActions")} className="flex flex-wrap items-start gap-3 [&_[data-slot=button]]:h-12 [&_[data-slot=button]]:px-5 [&_[data-slot=button]]:text-base">
      {can(me, "workOrders.create") && can(me, "vehicles.manage") && <ReceptionForm newCustomers={can(me, "customers.manage")} timeZone={timeZone} />}
      {can(me, "workOrders.create") && (
        <CreateForm
          endpoint="/work-orders"
          schema="createWorkOrder"
          title={workOrders("new")}
          openLabel={workOrders("new")}
          openVariant={can(me, "vehicles.manage") ? "outline" : undefined}
          successText={workOrders("created")}
          redirectTo="/ordenes/{id}"
          timeZone={timeZone}
          fields={workOrderFields(workOrders, priority as (v: string) => string, timeZone)}
        />
      )}
      {can(me, "appointments.manage") && (
        <CreateForm
          endpoint="/appointments"
          schema="createAppointment"
          timeZone={timeZone}
          title={agenda("newAppointment")}
          openLabel={agenda("newAppointment")}
          openVariant="outline"
          successText={agenda("created")}
          fields={appointmentFields(agenda, timeZone)}
        />
      )}
      {can(me, "customers.manage") && (
        <CreateForm endpoint="/customers" schema="createCustomer" title={customers("new")} openLabel={customers("new")} openVariant="outline" successText={customers("created")} fields={customerFields(customers)} />
      )}
      {!can(me, "workOrders.create") && !can(me, "customers.manage") && (
        <Link href="/mi-jornada" className={buttonVariants({ size: "lg" })}>
          {t("goToMyDay")}
        </Link>
      )}
    </section>
  );
}

function Stat({ label, value, detail, href }: { label: string; value: string; detail?: string; href: string }) {
  const { area, item } = navItemOf(href)!;
  return (
    <Link href={href} className={`area-${area} grid content-between gap-3 rounded-xl bg-card p-4 ring-1 ring-border transition-shadow hover:ring-2 hover:ring-(--area)`}>
      <p className="flex items-start gap-2 text-sm text-muted-foreground">
        <item.icon className="mt-px size-5 shrink-0 text-(--area)" strokeWidth={1.75} aria-hidden />
        {label}
      </p>
      <div className="grid gap-1">
        <p className="text-[1.75rem] leading-none font-semibold tabular-nums">{value}</p>
        <p className="text-xs text-muted-foreground">{detail ?? "\u00a0"}</p>
      </div>
    </Link>
  );
}

// The same colours as the status labels.
const BAR = { idle: "bg-muted-foreground/60", wait: "bg-signal", busy: "bg-info", done: "bg-positive", error: "bg-destructive", off: "bg-muted-foreground/60" };

function WorkOrdersByStatus({ overview }: { overview: OverviewDto }) {
  const counts = new Map(overview.workOrdersByStatus.map((r) => [r.status, r.count]));
  const rows = WORK_ORDER_STATUSES.filter((s) => s !== "CANCELLED" && s !== "DELIVERED");
  const total = rows.reduce((sum, s) => sum + (counts.get(s) ?? 0), 0);
  const max = Math.max(1, ...rows.map((s) => counts.get(s) ?? 0));
  const waiting = (s: WorkOrderStatus) => STATUS_TONE[s] === "wait";
  const t = useTranslations();
  return (
    <Panel title={t("dashboard.byStatus")}>
      <p className="-mt-2 text-sm text-muted-foreground">
        {t.rich("dashboard.inWorkshop", {
          total,
          waiting: rows.filter(waiting).reduce((s, r) => s + (counts.get(r) ?? 0), 0),
          n: (chunks) => <span className="font-mono text-foreground tabular-nums">{chunks}</span>,
          w: (chunks) => <span className="font-mono text-signal tabular-nums">{chunks}</span>,
        })}
      </p>
      <ol className="grid gap-1 text-sm">
        {rows.map((s) => {
          const n = counts.get(s) ?? 0;
          return (
            <li key={s}>
              <Link
                href={serialize.workOrders("/ordenes", { estado: s })}
                className="grid grid-cols-[11rem_1fr_2rem] items-center gap-3 rounded-md px-1 py-1.5 transition-colors hover:bg-muted/60"
              >
                <span className={n === 0 ? "text-muted-foreground" : undefined}>{t(`enums.workOrderStatus.${s}`)}</span>
                <span className="h-2.5 rounded-full bg-muted" aria-hidden>
                  {n > 0 && <span className={`block h-2.5 rounded-full ${BAR[STATUS_TONE[s]]}`} style={{ width: `${(n / max) * 100}%` }} />}
                </span>
                <span className={`text-right font-mono tabular-nums ${n === 0 ? "text-muted-foreground" : ""}`}>{n}</span>
              </Link>
            </li>
          );
        })}
      </ol>
    </Panel>
  );
}

function LowStock({ items }: { items: NonNullable<OverviewDto["lowStock"]> }) {
  const t = useTranslations("dashboard");
  return (
    <Panel title={t("lowStock")}>
      {items.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("noLowStock")}</p>
      ) : (
        <ShowMore total={items.length}>
        <ul className="grid gap-1 text-sm">
          {/* Most urgent first: only the first ones are seen. */}
          {items.toSorted((a, b) => Number(a.available) / Number(a.minStock) - Number(b.available) / Number(b.minStock)).map((p) => (
            <li key={p.id}>
              <Link href={`/inventario/${p.id}`} className="grid gap-0.5 rounded-md px-1 py-1.5 transition-colors hover:bg-muted/60">
                <span className="flex items-baseline justify-between gap-3">
                  <span className="truncate">{p.name}</span>
                  <span className="shrink-0 font-mono text-signal tabular-nums">{formatQty(p.available, p.unit)}</span>
                </span>
                <span className="flex justify-between gap-3 text-xs text-muted-foreground">
                  <span className="font-mono">{p.sku}</span>
                  <span className="tabular-nums">{t("minimum", { qty: formatQty(p.minStock, p.unit) })}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
        </ShowMore>
      )}
    </Panel>
  );
}

function Utilization({ rows }: { rows: WorkerUtilizationDto[] }) {
  const t = useTranslations("dashboard");
  return (
    <div className="grid gap-3">
      <SectionTitle>{t("employeesInMonth")}</SectionTitle>
      <ShowMore total={rows.length}>
      <DataTable
        rows={rows}
        rowKey={(r) => r.employeeId}
        columns={[
          {
            header: t("employee"),
            cell: (r) => (
              <>
                {r.name} <span className="text-muted-foreground">({r.code})</span>
              </>
            ),
          },
          { header: t("presence"), kind: "number", cell: (r) => minutes(r.presenceMinutes) },
          { header: t("worked"), kind: "number", cell: (r) => minutes(r.workedMinutes) },
          { header: t("workedRatio"), kind: "number", cell: (r) => ratio(r.ratio) },
          { header: t("plannedLoad"), kind: "number", cell: (r) => minutes(r.plannedMinutes) },
          {
            header: t("estimatedActual"),
            kind: "number",
            cell: (r) => (r.estimatedMinutes ? `${minutes(r.estimatedMinutes)} / ${minutes(r.actualMinutes)}` : null),
          },
        ]}
      />
      </ShowMore>
      <p className="text-xs text-muted-foreground">
        {t("utilizationLegend")}
      </p>
    </div>
  );
}

function Margins({ rows }: { rows: NonNullable<OverviewDto["margins"]> }) {
  const t = useTranslations("dashboard");
  return (
    <div className="grid gap-3">
      <SectionTitle>{t("margins")}</SectionTitle>
      <ShowMore total={rows.length}>
      <DataTable
        rows={rows}
        rowKey={(r) => r.workOrderId}
        empty={<p className="text-sm text-muted-foreground">{t("noInvoicedWorkOrders")}</p>}
        columns={[
          {
            header: t("workOrder"),
            cell: (r) => (
              <>
                <Link href={`/ordenes/${r.workOrderId}`} className="font-mono hover:underline">
                  {r.code}
                </Link>{" "}
                <Plate plate={r.plate} serial={r.serial} className="ml-2" />
              </>
            ),
          },
          { header: t("revenue"), kind: "number", cell: (r) => eur.format(Number(r.revenue)) },
          { header: t("partsCost"), kind: "number", cell: (r) => eur.format(Number(r.partsCost)) },
          { header: t("laborCost"), kind: "number", cell: (r) => eur.format(Number(r.laborCost)) },
          {
            header: t("margin"),
            kind: "number",
            cell: (r) => (
              <>
                {eur.format(Number(r.margin))} <span className="text-muted-foreground">({ratio(r.marginPct)})</span>
              </>
            ),
          },
        ]}
      />
      </ShowMore>
      <p className="text-xs text-muted-foreground">{t("marginsLegend")}</p>
    </div>
  );
}
