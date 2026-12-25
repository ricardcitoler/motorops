import { useTranslations } from "next-intl";
import type { AnalyticsDto, Compared } from "@motorops/shared";
import { BarList, ColumnChart, type AxisLabel } from "@/components/charts";
import { Figure } from "@/components/figure";
import { AXIS_LABELS } from "@/components/metric-chart";
import type { ChartUnit } from "@/lib/chart-format";
import { ChartPanel, Preset } from "./presets";

/** The built-in analytics: the same for everyone, with each block according to the viewer's permissions. */
export function General({ data, labels }: { data: AnalyticsDto; labels: AxisLabel[] }) {
  const t = useTranslations("analytics");
  const sections = [
    data.revenue && ["facturacion", t("sections.revenue")],
    (data.customers || data.vehicles) && ["clientes", t("sections.customers")],
    ["taller", t("sections.workshop")],
    data.purchases && ["compras", t("sections.purchases")],
  ].filter(Boolean) as [string, string][];
  const { revenue, purchases, customers, vehicles, workOrders: wo, employees } = data;
  const num = (v: string) => Number(v);

  return (
    <>
      <nav aria-label={t("sectionsLabel")} className="-mt-2 flex flex-wrap gap-x-5 gap-y-1 border-b pb-3 text-sm">
        {sections.map(([id, label]) => (
          <a key={id} href={`#${id}`} className="text-muted-foreground underline-offset-4 hover:text-foreground hover:underline">
            {label}
          </a>
        ))}
      </nav>

      <dl className="grid grid-cols-[repeat(auto-fit,minmax(12rem,1fr))] gap-3">
        {revenue && (
          <>
            <Stat label={t("kpi.invoiced")} value={revenue.invoicedNet} unit="eur" good="up" detail={t("kpi.invoiceCount", { n: revenue.invoiceCount.current })} />
            <Stat label={t("kpi.collected")} value={revenue.collected} unit="eur" />
            <Stat label={t("kpi.averageTicket")} value={revenue.averageTicket} unit="eur" detail={t("kpi.perInvoice")} />
          </>
        )}
        {customers && <Stat label={t("kpi.newCustomers")} value={customers.created} unit="count" good="up" detail={t("kpi.customerRecords")} />}
        <Stat label={t("kpi.closedWorkOrders")} value={wo.closed} unit="count" good="up" detail={t("kpi.openedWorkOrders", { n: wo.opened.current })} />
        <Stat
          label={t("kpi.leadTime")}
          value={wo.averageLeadDays === null ? null : String(wo.averageLeadDays)}
          format={(v) => t("kpi.days", { n: v })}
          detail={t("kpi.leadTimeDetail")}
        />
        {purchases && <Stat label={t("kpi.purchases")} value={purchases.received} unit="eur" detail={t("kpi.ordersSent", { n: purchases.ordersSent })} />}
      </dl>

      {revenue && (
        <Section id="facturacion" title={t("sections.revenue")}>
          <ChartPanel span={4} title={t("revenue.byKind")} note={t("revenue.byKindNote")}>
            <ColumnChart
              label={t("revenue.byKind")}
              labels={labels}
              maxLabels={AXIS_LABELS[4]}
              unit="eur"
              stacked
              series={[
                { name: t("revenue.labor"), values: revenue.byBucket.map((b) => num(b.labor)) },
                { name: t("revenue.parts"), values: revenue.byBucket.map((b) => num(b.parts)) },
                { name: t("revenue.other"), values: revenue.byBucket.map((b) => num(b.other)) },
              ]}
            />
          </ChartPanel>
          <ChartPanel span={2} title={t("revenue.collectedByMethod")} note={t("revenue.collectedNote")}>
            <BarList unit="eur" empty={t("empty")} rows={revenue.collectedByMethod.map((m) => ({ label: t(`methods.${m.method}`), value: num(m.amount) }))} />
          </ChartPanel>
          <ChartPanel span={3} title={t("revenue.topCustomers")}>
            <BarList unit="eur" empty={t("empty")} rows={revenue.topCustomers.map((c) => ({ label: c.name, value: num(c.amount) }))} />
          </ChartPanel>
          <ChartPanel span={3} title={t("revenue.quotes")} note={wo.quotes.sent ? t("revenue.acceptance", { pct: Math.round((wo.quotes.accepted / wo.quotes.sent) * 100) }) : undefined}>
            <BarList
              unit="count"
              empty={t("empty")}
              rows={[
                { label: t("revenue.quotesAccepted"), value: wo.quotes.accepted },
                { label: t("revenue.quotesRejected"), value: wo.quotes.rejected },
                { label: t("revenue.quotesPending"), value: wo.quotes.sent - wo.quotes.accepted - wo.quotes.rejected },
              ]}
            />
          </ChartPanel>
        </Section>
      )}

      {(customers || vehicles) && (
        <Section id="clientes" title={t("sections.customers")}>
          {customers && <Preset name="returningCustomers" span={vehicles ? 4 : 6} data={data} labels={labels} />}
          {vehicles && (
            <>
              <ChartPanel span={customers ? 2 : 6} title={t("vehicles.new")} note={t("vehicles.newNote", { n: vehicles.created.current })}>
                <ColumnChart label={t("vehicles.new")} labels={labels} maxLabels={AXIS_LABELS[2]} unit="count" series={[{ name: t("vehicles.newSeries"), values: vehicles.newByBucket }]} />
              </ChartPanel>
              <ChartPanel span={3} title={t("vehicles.topMakes")} note={t("vehicles.servicedNote", { n: vehicles.serviced })}>
                <BarList unit="count" empty={t("empty")} rows={vehicles.topMakes.map((m) => ({ label: m.name, value: m.count }))} />
              </ChartPanel>
              <Preset name="vehicleAge" span={3} data={data} labels={labels} />
            </>
          )}
        </Section>
      )}

      <Section id="taller" title={t("sections.workshop")}>
        <Preset name="workOrderFlow" span={employees ? 3 : 6} data={data} labels={labels} />
        {employees && (
          <>
            <ChartPanel span={3} title={t("employees.worked")} note={t("employees.workedNote")}>
              <ColumnChart label={t("employees.worked")} labels={labels} maxLabels={AXIS_LABELS[3]} unit="hours" series={[{ name: t("employees.workedSeries"), values: employees.workedByBucket }]} />
            </ChartPanel>
            <Preset name="workerUse" span={6} data={data} labels={labels} />
          </>
        )}
      </Section>

      {purchases && (
        <Section id="compras" title={t("sections.purchases")}>
          <ChartPanel span={2} title={t("purchases.received")} note={t("purchases.receivedNote")}>
            <ColumnChart label={t("purchases.received")} labels={labels} maxLabels={AXIS_LABELS[2]} unit="eur" series={[{ name: t("purchases.receivedSeries"), values: purchases.byBucket.map(num) }]} />
          </ChartPanel>
          <ChartPanel span={2} title={t("purchases.newProducts")} note={t("purchases.newProductsNote", { n: purchases.newProductsByBucket.reduce((a, b) => a + b, 0) })}>
            <ColumnChart label={t("purchases.newProducts")} labels={labels} maxLabels={AXIS_LABELS[2]} unit="count" series={[{ name: t("purchases.newProductsSeries"), values: purchases.newProductsByBucket }]} />
          </ChartPanel>
          <ChartPanel span={2} title={t("purchases.topSuppliers")}>
            <BarList unit="eur" empty={t("empty")} rows={purchases.topSuppliers.map((s) => ({ label: s.name, value: num(s.amount) }))} />
          </ChartPanel>
        </Section>
      )}
    </>
  );
}

function Section({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <section id={id} className="grid scroll-mt-6 gap-3">
      <h2 className="text-lg font-medium">{title}</h2>
      <div className="grid gap-3 lg:grid-cols-6">{children}</div>
    </section>
  );
}

/** Figure for the period; with `Compared`, the change versus the previous one. */
function Stat({ label, value, unit = "count", ...figure }: { label: string; value: string | null | Compared<string> | Compared<number>; unit?: ChartUnit; format?: (v: number) => string; good?: "up"; detail?: string }) {
  const compared = value !== null && typeof value === "object";
  return (
    <div className="grid content-between gap-3 rounded-xl bg-card p-5 ring-1 ring-border">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd>
        <Figure {...figure} unit={unit} current={compared ? Number(value.current) : value === null ? null : Number(value)} previous={compared ? Number(value.previous) : undefined} />
      </dd>
    </div>
  );
}
