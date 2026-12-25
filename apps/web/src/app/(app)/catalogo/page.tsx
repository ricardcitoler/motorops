import { Suspense } from "react";
import { getTranslations } from "next-intl/server";
import Link from "next/link";
import { can, capacityAt, CATALOG_TYPES, dateInZone, POWER_SOURCES, type CatalogModelDto, type Page } from "@motorops/shared";
import { ActionButton } from "@/components/actions";
import { CreateForm } from "@/components/create-form";
import { DataTable } from "@/components/data-table";
import { CatalogModelActions } from "@/components/entity-actions";
import { Forbidden, Pagination } from "@/components/list-page";
import { PageTitle } from "@/components/page-title";
import { RowMenu } from "@/components/row-menu";
import { ListToolbar } from "@/components/section";
import { QueryNumber, QuerySelect, SearchBox } from "@/components/url-filters";
import { pageTitle } from "@/i18n/metadata";
import { apiGet, getMe } from "@/lib/api.server";
import { catalogFields, kilos, metres } from "@/lib/catalog-fields";
import { exportHref } from "@/lib/exports";
import { listQuery } from "@/lib/list-query";
import { loadParams, serialize } from "@/lib/search-params";

export const generateMetadata = pageTitle("catalog");

export default async function CatalogPage({ searchParams }: PageProps<"/catalogo">) {
  const t = await getTranslations("catalog");
  return (
    <section className="grid gap-6">
      <div className="grid gap-2">
        <PageTitle>{t("title")}</PageTitle>
        <Link href="/wiki/catalogo" className="justify-self-start text-sm text-primary underline underline-offset-4">
          {t("guide")}
        </Link>
      </div>
      <Suspense fallback={<p className="text-muted-foreground">{t("loading")}</p>}>
        <Models searchParams={searchParams} />
      </Suspense>
    </section>
  );
}

async function Models({ searchParams }: Pick<PageProps<"/catalogo">, "searchParams">) {
  const params = await loadParams.catalog(searchParams);
  const { q, page, marca, tipo, energia, entorno, carga, altura, pasillo } = params;
  const me = await getMe();
  if (!can(me, "catalog.view")) return <Forbidden what="catalog" />;
  const [t, te] = await Promise.all([getTranslations("catalog"), getTranslations("enums")]);
  const e = te as unknown as (key: string) => string;
  const manage = can(me, "catalog.manage");
  const today = dateInZone(new Date(), me.organization.timezone);
  const liftMm = altura ? Math.round(altura * 1000) : null;
  const query = listQuery(params, me.organization.timezone, {
    ...(marca && { brand: marca }),
    ...(tipo && { type: tipo }),
    ...(energia && { power: energia }),
    ...(entorno && { environment: entorno }),
    ...(carga && { loadKg: String(carga) }),
    ...(liftMm && { liftMm: String(liftMm) }),
    ...(pasillo && { aisleMm: String(Math.round(pasillo * 1000)) }),
  });
  const [data, brands] = await Promise.all([apiGet<Page<CatalogModelDto>>(`/catalog/models?${query}`), apiGet<string[]>("/catalog/brands")]);
  const filtered = q || marca || tipo || energia || entorno || carga || altura || pasillo;
  const enumOptions = (all: string, prefix: string, values: readonly string[]) => [{ value: "", label: all }, ...values.map((v) => ({ value: v, label: e(`${prefix}.${v}`) }))];

  return (
    <>
      <ListToolbar exportHref={exportHref("catalog", query)}>
        <div className="flex flex-wrap items-end gap-3">
          <SearchBox label={t("search")} placeholder={t("searchPlaceholder")} className="w-full sm:w-64" />
          <QueryNumber param="carga" label={t("load")} placeholder="1500" />
          <QueryNumber param="altura" label={t("lift")} step="0.1" placeholder="4,5" />
          <QueryNumber param="pasillo" label={t("aisleFilter")} step="0.1" placeholder="3" />
          <QuerySelect param="entorno" label={t("environment")} defaultValue="" options={enumOptions(t("allEnvironments"), "catalogEnvironment", ["INDOOR", "OUTDOOR"])} />
          <QuerySelect param="tipo" label={t("type")} defaultValue="" options={enumOptions(t("allTypes"), "catalogType", CATALOG_TYPES)} />
          <QuerySelect param="energia" label={t("power")} defaultValue="" options={enumOptions(t("allPowers"), "powerSource", POWER_SOURCES)} />
          <QuerySelect param="marca" label={t("brand")} defaultValue="" options={[{ value: "", label: t("allBrands") }, ...brands.map((b) => ({ value: b, label: b }))]} />
        </div>
        {manage && (
          <CreateForm endpoint="/catalog/models" schema="createCatalogModel" title={t("new")} openLabel={t("new")} successText={t("created")} redirectTo="/catalogo/{id}" fields={catalogFields(t, e, today)} />
        )}
      </ListToolbar>
      {liftMm && <p className="max-w-3xl text-sm text-muted-foreground">{t("liftWarning")}</p>}
      <DataTable
        rows={data.items}
        rowKey={(m) => m.id}
        empty={filtered ? t("noMatch") : t("empty")}
        columns={[
          {
            header: t("model"),
            sort: "model",
            cell: (m) => (
              <>
                <Link href={`/catalogo/${m.id}`} className="font-medium underline-offset-4 hover:underline">
                  {m.brand} {m.model}
                </Link>
                {m.series && <span className="block text-xs text-muted-foreground">{t("series")} {m.series}</span>}
              </>
            ),
          },
          {
            header: t("type"),
            sort: "type",
            cell: (m) => (
              <>
                {te(`catalogType.${m.type}`)}
                <span className="block text-xs text-muted-foreground">
                  {[m.power && te(`powerSource.${m.power}`), m.environment && te(`catalogEnvironment.${m.environment}`)].filter(Boolean).join(" · ")}
                </span>
              </>
            ),
          },
          { header: t("capacity"), sort: "capacityKg", kind: "number", cell: (m) => t("kg", { n: kilos(m.capacityKg) }) },
          {
            header: t("atLift", { h: metres(liftMm ?? 0) }),
            kind: "number",
            show: !!liftMm,
            cell: (m) => {
              const kg = capacityAt(m, liftMm!);
              return kg === null ? <span className="text-muted-foreground">{t("notPublished")}</span> : <span className="font-medium">{t("kg", { n: kilos(kg) })}</span>;
            },
          },
          { header: t("maxLift"), sort: "maxLiftMm", kind: "number", cell: (m) => m.maxLiftMm && t("m", { n: metres(m.maxLiftMm) }) },
          { header: t("aisle"), sort: "aisleMm", kind: "number", cell: (m) => m.aisleMm && t("m", { n: metres(m.aisleMm) }) },
          {
            header: t("notes"),
            cell: (m) =>
              m.notes.length > 0 && (
                <ul className="grid max-w-sm min-w-56 gap-1 text-sm whitespace-normal">
                  {m.notes.map((n) => (
                    <li key={n.id}>
                      <span className={n.kind === "AVOID" ? "text-destructive" : "font-medium"}>{te(`catalogNoteKind.${n.kind}`)}:</span> {n.text}
                    </li>
                  ))}
                </ul>
              ),
          },
          {
            header: "",
            kind: "actions",
            show: manage,
            cell: (m) => (
              <RowMenu label={`${m.brand} ${m.model}`}>
                <CatalogModelActions item={m} fields={catalogFields(t, e, today, m)} />
              </RowMenu>
            ),
          },
        ]}
      />
      {manage && !filtered && data.total === 0 && <ActionButton method="POST" path="/catalog/base" label={t("base")} variant="default" icon="plus" successText={t("baseLoaded")} />}
      <Pagination page={page} total={data.total} pageSize={data.pageSize} href={(p) => serialize.catalog("/catalogo", { ...params, page: p })} />
    </>
  );
}
