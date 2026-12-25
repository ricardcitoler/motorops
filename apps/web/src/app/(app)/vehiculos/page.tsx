import { PageTitle } from "@/components/page-title";
import { Suspense } from "react";
import { vehicleFields } from "@/lib/entity-fields";
import { getTranslations } from "next-intl/server";
import { can, type Page, type VehicleDto } from "@motorops/shared";
import { Forbidden, Pagination } from "@/components/list-page";
import { FilterLink } from "@/components/filter-link";
import { SearchBox } from "@/components/url-filters";
import { CreateForm } from "@/components/create-form";
import { ImportLink } from "@/components/import-page";
import { listQuery } from "@/lib/list-query";
import { exportHref } from "@/lib/exports";
import { loadParams, serialize } from "@/lib/search-params";
import { VehiclesTable } from "@/components/vehicles-table";
import { ListToolbar } from "@/components/section";
import { apiGet, getMe } from "@/lib/api.server";
import { pageTitle } from "@/i18n/metadata";

export const generateMetadata = pageTitle("vehicles");

export default async function VehiclesPage({ searchParams }: PageProps<"/vehiculos">) {
  const t = await getTranslations("vehicles");
  return (
    <section className="grid gap-6">
      <PageTitle>{t("title")}</PageTitle>
      <Suspense fallback={<p className="text-muted-foreground">{t("loading")}</p>}>
        <Vehicles searchParams={searchParams} />
      </Suspense>
    </section>
  );
}

async function Vehicles({ searchParams }: Pick<PageProps<"/vehiculos">, "searchParams">) {
  const params = await loadParams.vehicles(searchParams);
  const { q, page, tipo } = params;
  const me = await getMe();
  const t = await getTranslations("vehicles");
  if (!can(me, "vehicles.view")) return <Forbidden what="vehicles" />;
  const manage = can(me, "vehicles.manage");
  const query = listQuery(params, me.organization.timezone, tipo ? { kind: tipo === "maquinas" ? "MACHINE" : "VEHICLE" } : {});
  const data = await apiGet<Page<VehicleDto>>(`/vehicles?${query}`);

  return (
    <>
      <ListToolbar exportHref={exportHref("vehicles", query)}>
        <div className="flex flex-wrap items-end gap-4">
          <SearchBox label={t("search")} placeholder={t("searchPlaceholder")} />
          {(["vehiculos", "maquinas"] as const).map((k) => (
            <FilterLink key={k} href={serialize.vehicles("/vehiculos", { ...params, page: null, tipo: tipo === k ? null : k })} active={tipo === k}>
              {t(`only.${k}`)}
            </FilterLink>
          ))}
        </div>
        {manage && (
          <div className="flex flex-wrap gap-2">
            <ImportLink href={tipo === "maquinas" ? "/vehiculos/importar/maquinas" : "/vehiculos/importar"} />
            <CreateForm
              endpoint="/vehicles" schema="createVehicle"
              extra={{ kind: "MACHINE" }}
              title={t("newMachine")}
              openLabel={t("newMachine")}
              openVariant="outline"
              successText={t("machineAdded")}
              redirectTo="/vehiculos/{id}"
              fields={vehicleFields(t, undefined, true, true)}
            />
            <CreateForm endpoint="/vehicles" schema="createVehicle" title={t("new")} openLabel={t("new")} successText={t("added")} redirectTo="/vehiculos/{id}" fields={vehicleFields(t)} />
          </div>
        )}
      </ListToolbar>
      {data.items.length === 0 ? (
        <p className="text-muted-foreground">{q || tipo ? t("noMatch") : t("empty")}</p>
      ) : (
        <VehiclesTable vehicles={data.items} showCustomer sortable manage={manage} />
      )}
      <Pagination page={page} total={data.total} pageSize={data.pageSize} href={(p) => serialize.vehicles("/vehiculos", { ...params, page: p })} />
    </>
  );
}
