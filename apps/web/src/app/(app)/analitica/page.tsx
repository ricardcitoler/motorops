import { Segmented } from "@/components/segmented";
import { PageTitle } from "@/components/page-title";
import { Suspense } from "react";
import { getLocale, getTranslations } from "next-intl/server";
import {
  analyticsBuckets,
  can,
  dateInZone,
  monthStart,
  visibleMetrics,
  weekStart,
  zonedToUtc,
  type AnalyticsBucket,
  type AnalyticsDto,
  type DashboardDataDto,
  type DashboardDto,
  type DashboardSummaryDto,
  type MetricPeriod,
} from "@motorops/shared";
import { ActionButton } from "@/components/actions";
import { ChartBuilder } from "@/components/chart-builder";
import { CreateForm } from "@/components/create-form";
import { Forbidden } from "@/components/list-page";
import { RowMenu } from "@/components/row-menu";
import { TabNav } from "@/components/tab-nav";
import { ApiError, apiGet, getMe } from "@/lib/api.server";
import { addDays, formatLongDate } from "@/lib/format";
import { bucketLabels } from "@/lib/metric-labels";
import { ANALYTICS_PERIODS, loadParams, serialize, type AnalyticsPeriod } from "@/lib/search-params";
import { pageTitle } from "@/i18n/metadata";
import type { Locale } from "@/i18n/config";
import { DashboardGrid } from "./_sections/dashboard";
import { General } from "./_sections/general";

export const generateMetadata = pageTitle("analytics");

const shiftMonth = (date: string, months: number) => {
  const [y, m] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1 + months, 1)).toISOString().slice(0, 10);
};

/** First local day and bucket of each period: full weeks from Monday, months from the 1st. */
function periodStart(period: AnalyticsPeriod, today: string): { start: string; bucket: AnalyticsBucket } {
  switch (period) {
    case "5s":
      return { start: addDays(weekStart(today), -28), bucket: "week" };
    case "13s":
      return { start: addDays(weekStart(today), -84), bucket: "week" };
    case "6m":
      return { start: shiftMonth(monthStart(today), -5), bucket: "month" };
    case "12m":
      return { start: shiftMonth(monthStart(today), -11), bucket: "month" };
    case "anio":
      return { start: `${today.slice(0, 4)}-01-01`, bucket: "month" };
  }
}

export default async function AnalyticsPage({ searchParams }: PageProps<"/analitica">) {
  const t = await getTranslations("analytics");
  return (
    <section className="grid gap-8">
      <Suspense fallback={<PageTitle>{t("title")}</PageTitle>}>
        <Analytics searchParams={searchParams} />
      </Suspense>
    </section>
  );
}

async function Analytics({ searchParams }: Pick<PageProps<"/analitica">, "searchParams">) {
  const { periodo, panel } = await loadParams.analytics(searchParams);
  const [me, t, d, locale] = await Promise.all([getMe(), getTranslations("analytics"), getTranslations("dashboards"), getLocale() as Promise<Locale>]);
  if (!can(me, "analytics.view")) return <Forbidden what="analytics" />;
  const timeZone = me.organization.timezone;
  const today = dateInZone(new Date(), timeZone);
  const { start, bucket } = periodStart(periodo, today);
  const period: MetricPeriod = { from: zonedToUtc(`${start}T00:00`, timeZone), to: zonedToUtc(`${addDays(today, 1)}T00:00`, timeZone), bucket };
  const query = new URLSearchParams(period);

  const panels = await apiGet<DashboardSummaryDto[]>("/dashboards");
  // Without a dashboard in the URL, the home one; a dashboard that no longer exists (or is no longer shared) falls back to the general one.
  const current = panel ? panels.find((p) => p.id === panel) : panels.find((p) => p.isHome);
  const [dashboard, data] = current
    ? await Promise.all([apiGet<DashboardDto>(`/dashboards/${current.id}`), apiGet<DashboardDataDto>(`/dashboards/${current.id}/data?${query}`)]).catch((e) => {
        if (e instanceof ApiError && e.status === 404) return [null, null] as const;
        throw e;
      })
    : [null, null];
  const general = !dashboard || dashboard.widgets.some((w) => w.kind === "preset") ? await apiGet<AnalyticsDto>(`/analytics?${query}`) : null;

  const keys = analyticsBuckets(period.from, period.to, bucket, timeZone).map((b) => b.key);
  const labels = bucketLabels(keys, bucket, locale, (date) => t("weekOf", { date }));
  const href = (id: string) => serialize.analytics("/analitica", { periodo, panel: id });
  // `{id}` is replaced by the form: it cannot go through the serializer, which would encode it.
  const created = `${serialize.analytics("/analitica", { periodo })}${periodo === "13s" ? "?" : "&"}panel={id}`;
  const newPanel = { endpoint: "/dashboards", schema: "createDashboard", title: d("newPanel"), successText: d("panelCreated"), redirectTo: created } as const;
  const copyOf = (from: string, name: string) => ({ ...newPanel, fields: [{ name: "name", label: d("name"), required: true, defaultValue: name }], extra: { from }, openVariant: "outline" as const, icon: false });

  return (
    <>
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="grid gap-1">
          <p className="text-sm text-muted-foreground">{me.organization.name}</p>
          <PageTitle>{t("title")}</PageTitle>
        </div>
        <Segmented
          label={t("period")}
          options={ANALYTICS_PERIODS.map((p) => ({ href: serialize.analytics("/analitica", { periodo: p, panel }), label: t(`periods.${p}`), active: p === periodo }))}
        />
      </header>

      <div className="-mt-2 flex min-w-0 flex-wrap items-end justify-between gap-3">
        <div className="min-w-0 flex-1 overflow-x-auto">
          <TabNav
            label={d("panels")}
            tabs={[{ href: href("general"), label: d("general"), active: !dashboard }, ...panels.map((p) => ({ href: href(p.id), label: p.name, active: p.id === dashboard?.id }))]}
          />
        </div>
        <CreateForm
          {...newPanel}
          openLabel={d("newPanel")}
          openVariant="outline"
          fields={[
            { name: "name", label: d("name"), required: true },
            {
              name: "from",
              label: d("from"),
              type: "select",
              options: [
                { value: "empty", label: d("fromEmpty") },
                { value: "general", label: d("fromGeneral") },
                ...panels.map((p) => ({ value: p.id, label: d("fromPanel", { name: p.name }) })),
              ],
            },
          ]}
        />
      </div>

      <div className="-mt-3 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          {t("range", { from: formatLongDate(start, locale, { dateStyle: "long" }), to: formatLongDate(today, locale, { dateStyle: "long" }) })}
          {dashboard && !dashboard.mine && ` ${d("sharedBy", { name: dashboard.ownerName })}`}
          {dashboard?.mine && dashboard.shared && ` ${d("isShared")}.`}
          {dashboard?.isHome && ` ${d("isHome")}.`}
        </p>
        {!dashboard ? (
          <CreateForm key="general" {...copyOf("general", d("defaultName"))} openLabel={d("customize")} />
        ) : !dashboard.mine ? (
          <CreateForm key={dashboard.id} {...copyOf(dashboard.id, dashboard.name)} openLabel={d("copy")} />
        ) : (
          <div className="flex items-center gap-2">
            <ChartBuilder key={dashboard.id} dashboardId={dashboard.id} catalog={catalogOf(me)} period={period} />
            <RowMenu label={dashboard.name}>
              <CreateForm
                method="PATCH"
                endpoint={`/dashboards/${dashboard.id}`}
                schema="updateDashboard"
                title={d("rename")}
                openLabel={d("rename")}
                successText={d("renamed")}
                fields={[{ name: "name", label: d("name"), required: true, defaultValue: dashboard.name }]}
              />
              <ActionButton
                method="PATCH"
                path={`/dashboards/${dashboard.id}`}
                body={{ isHome: !dashboard.isHome }}
                label={dashboard.isHome ? d("unsetHome") : d("setHome")}
                variant="ghost"
              />
              {can(me, "dashboards.share") && (
                <ActionButton
                  method="PATCH"
                  path={`/dashboards/${dashboard.id}`}
                  body={{ shared: !dashboard.shared }}
                  label={dashboard.shared ? d("unshare") : d("share")}
                  confirmText={dashboard.shared ? undefined : d("shareConfirm")}
                  variant="ghost"
                />
              )}
              <ActionButton
                method="DELETE"
                path={`/dashboards/${dashboard.id}`}
                label={d("delete")}
                danger
                confirmText={d("deleteConfirm", { name: dashboard.name })}
                redirectTo={href("general")}
                successText={d("deleted")}
              />
            </RowMenu>
          </div>
        )}
      </div>

      {dashboard ? <DashboardGrid dashboard={dashboard} data={data} general={general} labels={labels} catalog={catalogOf(me)} period={period} /> : <General data={general!} labels={labels} />}
    </>
  );
}

const catalogOf = (me: Parameters<typeof can>[0]) => visibleMetrics((p) => can(me, p));
