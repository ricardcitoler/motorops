import { PageTitle } from "@/components/page-title";
import { Suspense } from "react";
import { courtesyVehicleFields } from "@/lib/entity-fields";
import { getTranslations } from "next-intl/server";
import { can, type CourtesyState, type CourtesySummaryDto, type CourtesyVehicleDto, type Page } from "@motorops/shared";
import { Forbidden, Pagination } from "@/components/list-page";
import { QuerySelect, SearchBox } from "@/components/url-filters";
import { CreateForm } from "@/components/create-form";
import { CourtesyStat, CourtesyVehiclesTable } from "@/components/courtesy";
import { ListToolbar } from "@/components/section";
import { listQuery } from "@/lib/list-query";
import { COURTESY_FILTERS, loadParams, serialize } from "@/lib/search-params";
import { apiGet, getMe } from "@/lib/api.server";
import { pageTitle } from "@/i18n/metadata";

export const generateMetadata = pageTitle("courtesy");

/** URL filter (Spanish) → API status. */
const STATE_OF: Record<(typeof COURTESY_FILTERS)[number], CourtesyState> = {
  disponibles: "AVAILABLE",
  prestados: "ON_LOAN",
  taller: "MAINTENANCE",
  baja: "RETIRED",
};

export default async function CourtesyPage({ searchParams }: PageProps<"/sustitucion">) {
  const t = await getTranslations("courtesy");
  return (
    <section className="grid gap-6">
      <PageTitle>{t("title")}</PageTitle>
      <Suspense fallback={<p className="text-muted-foreground">{t("loading")}</p>}>
        <CourtesyVehicles searchParams={searchParams} />
      </Suspense>
    </section>
  );
}

async function CourtesyVehicles({ searchParams }: Pick<PageProps<"/sustitucion">, "searchParams">) {
  const params = await loadParams.courtesy(searchParams);
  const { q, page, estado } = params;
  const me = await getMe();
  const t = await getTranslations("courtesy");
  const fuel = await getTranslations("enums.fuelType");
  const status_ = await getTranslations("enums.courtesyStatus");
  if (!can(me, "courtesy.view")) return <Forbidden what="courtesy" />;
  const manage = can(me, "courtesy.manage");
  const timeZone = me.organization.timezone;
  const [data, summary] = await Promise.all([
    apiGet<Page<CourtesyVehicleDto>>(`/courtesy-vehicles?${listQuery(params, timeZone, estado ? { state: STATE_OF[estado] } : {})}`),
    apiGet<CourtesySummaryDto>("/courtesy-vehicles/summary"),
  ]);
  const href = (filter: (typeof COURTESY_FILTERS)[number] | null) => serialize.courtesy("/sustitucion", { q, estado: filter === estado ? null : filter });

  return (
    <>
      <p className="text-sm text-muted-foreground">{t("hint")}</p>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <CourtesyStat label={t("available")} value={summary.states.AVAILABLE} href={href("disponibles")} active={estado === "disponibles"} />
        <CourtesyStat
          label={t("onLoan")}
          value={summary.states.ON_LOAN}
          detail={summary.overdue ? t("overdueCount", { n: summary.overdue }) : undefined}
          href={href("prestados")}
          active={estado === "prestados"}
        />
        <CourtesyStat label={t("inWorkshop")} value={summary.states.MAINTENANCE} href={href("taller")} active={estado === "taller"} />
        <CourtesyStat label={t("retired")} value={summary.states.RETIRED} href={href("baja")} active={estado === "baja"} />
      </div>
      <ListToolbar>
        <div className="flex flex-wrap items-end gap-2">
          <SearchBox label={t("search")} placeholder={t("searchPlaceholder")} className="w-full max-w-sm" />
          <QuerySelect
            param="estado"
            label={t("state")}
            defaultValue=""
            options={[
              { value: "", label: t("fleet") },
              { value: "disponibles", label: t("available") },
              { value: "prestados", label: t("onLoan") },
              { value: "taller", label: t("inWorkshop") },
              { value: "baja", label: t("retired") },
            ]}
          />
        </div>
        {manage && (
          <CreateForm
            endpoint="/courtesy-vehicles"
            schema="createCourtesyVehicle"
            title={t("new")}
            openLabel={t("new")}
            successText={t("added")}
            redirectTo="/sustitucion/{id}"
            fields={courtesyVehicleFields(t, fuel as (v: string) => string, status_ as (v: string) => string)}
          />
        )}
      </ListToolbar>
      {data.items.length === 0 ? (
        <p className="text-muted-foreground">{q || estado ? t("noMatch") : t("empty")}</p>
      ) : (
        <CourtesyVehiclesTable vehicles={data.items} timeZone={timeZone} showCustomerLinks={can(me, "customers.view")} manage={manage} />
      )}
      <Pagination page={page} total={data.total} pageSize={data.pageSize} href={(p) => serialize.courtesy("/sustitucion", { ...params, page: p })} />
    </>
  );
}
