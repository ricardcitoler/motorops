import { PageTitle } from "@/components/page-title";
import { Suspense } from "react";
import { NextService } from "@/components/interventions";
import { MachineActions } from "@/components/entity-actions";
import { RowMenu } from "@/components/row-menu";
import { getTranslations } from "next-intl/server";
import Link from "next/link";
import { can, dateInZone, MACHINE_CATEGORIES, MACHINE_STATUSES, type ContractDto, type InterventionDto, type MachineDto, type Page } from "@motorops/shared";
import { CreateForm } from "@/components/create-form";
import { DataTable } from "@/components/data-table";
import { MachineStatusBadge } from "@/components/fleet";
import { Forbidden, Pagination } from "@/components/list-page";
import { QuerySelect, SearchBox } from "@/components/url-filters";
import { ListToolbar } from "@/components/section";
import { pageTitle } from "@/i18n/metadata";
import { apiGet, getMe } from "@/lib/api.server";
import { fleetEnums, machineFields, whereText } from "@/lib/fleet-fields";
import { formatDay } from "@/lib/format";
import { listQuery } from "@/lib/list-query";
import { exportHref } from "@/lib/exports";
import { loadParams, serialize } from "@/lib/search-params";
import { FleetTabs } from "./tabs";

export const generateMetadata = pageTitle("fleet");

export default async function FleetPage({ searchParams }: PageProps<"/flota">) {
  const t = await getTranslations("fleet");
  return (
    <section className="grid gap-6">
      <PageTitle>{t("title")}</PageTitle>
      <FleetTabs current="machines" />
      <Suspense fallback={<p className="text-muted-foreground">{t("loading")}</p>}>
        <Machines searchParams={searchParams} />
      </Suspense>
    </section>
  );
}

async function Machines({ searchParams }: Pick<PageProps<"/flota">, "searchParams">) {
  const params = await loadParams.fleet(searchParams);
  const { q, page, categoria, estado } = params;
  const me = await getMe();
  const [t, tf, te, ti, e] = await Promise.all([
    getTranslations("fleet"),
    getTranslations("fleetFields"),
    getTranslations("enums"),
    getTranslations("interventions"),
    fleetEnums(),
  ]);
  if (!can(me, "fleet.view")) return <Forbidden what="fleet" />;
  const timeZone = me.organization.timezone;
  const count = (status: string) => apiGet<Page<MachineDto>>(`/fleet/machines?status=${status}&pageSize=1`).then((p) => p.total);
  const query = listQuery(params, timeZone, { ...(categoria && { category: categoria }), ...(estado && { status: estado }) });
  const today = dateInZone(new Date(), timeZone);
  const [data, available, onContract, review, maintenance, overdue, late] = await Promise.all([
    apiGet<Page<MachineDto>>(`/fleet/machines?${query}`),
    count("AVAILABLE"),
    count("ON_CONTRACT"),
    count("REVIEW"),
    count("MAINTENANCE"),
    apiGet<Page<InterventionDto>>("/fleet/interventions?kind=MAINTENANCE&open=true&pageSize=100").then((p) => p.items.filter((i) => i.overdue)),
    can(me, "fleet.viewContracts")
      ? apiGet<Page<ContractDto>>("/fleet/contracts?endingWithinDays=0&pageSize=100&sort=endDate&dir=asc").then((p) => p.items.filter((c) => c.endDate! < today))
      : [],
  ]);
  const filtered = q || categoria || estado;

  return (
    <>
      <p className="text-sm text-muted-foreground tabular-nums">{t("summary", { available, onContract, review, maintenance })}</p>
      {late.length > 0 && (
        <p className="text-sm text-destructive">
          {t("lateCount", { n: late.length })}:{" "}
          {late.map((c, i) => (
            <span key={c.id}>
              {i > 0 && ", "}
              <Link href={`/flota/contratos/${c.id}`} className="underline underline-offset-4">
                {c.machineCode} ({c.customerName})
              </Link>
            </span>
          ))}
        </p>
      )}
      {overdue.length > 0 && (
        <p className="text-sm text-destructive tabular-nums">
          {ti("overdueCount", { n: overdue.length })}: {overdue.map((i) => i.machineCode).join(", ")}
        </p>
      )}
      <ListToolbar exportHref={exportHref("machines", query)}>
        <div className="flex flex-wrap items-end gap-3">
          <SearchBox label={t("search")} placeholder={t("searchPlaceholder")} />
          <QuerySelect
            param="categoria"
            label={t("category")}
            defaultValue=""
            options={[{ value: "", label: t("allCategories") }, ...MACHINE_CATEGORIES.map((c) => ({ value: c, label: te(`machineCategory.${c}`) }))]}
          />
          <QuerySelect
            param="estado"
            label={t("status")}
            defaultValue=""
            options={[{ value: "", label: t("allStatuses") }, ...MACHINE_STATUSES.map((s) => ({ value: s, label: te(`machineStatus.${s}`) }))]}
          />
        </div>
        {can(me, "fleet.manage") && (
          <CreateForm
            endpoint="/fleet/machines"
            schema="createMachine"
            title={t("new")}
            openLabel={t("new")}
            successText={t("created")}
            redirectTo="/flota/{id}"
            fields={machineFields(tf, e, { showCost: can(me, "fleet.viewCost") })}
          />
        )}
      </ListToolbar>
      <DataTable
        rows={data.items}
        rowKey={(m) => m.id}
        empty={filtered ? t("noMatch") : t("empty")}
        columns={[
          {
            header: t("machine"),
            sort: "code",
            cell: (m) => (
              <Link href={`/flota/${m.id}`} className="font-mono font-medium underline-offset-4 hover:underline">
                {m.code}
              </Link>
            ),
          },
          { header: tf("model"), sort: "model", cell: (m) => `${m.make} ${m.model}` },
          { header: t("category"), sort: "category", cell: (m) => te(`machineCategory.${m.category}`) },
          { header: t("status"), sort: "status", cell: (m) => <MachineStatusBadge status={m.status} /> },
          {
            header: ti("where"),
            className: "min-w-44 whitespace-normal",
            cell: (m) => (
              <span>
                {whereText(m.whereabouts, ti)}
                {m.currentContract && (
                  <span className="block text-xs text-muted-foreground">
                    {te(`contractType.${m.currentContract.type}`)}
                    {m.currentContract.endDate ? ` · ${t("until", { date: formatDay(m.currentContract.endDate) })}` : ""}
                  </span>
                )}
                {m.nextService && (
                  <span className="block text-xs">
                    <NextService machine={m} />
                  </span>
                )}
              </span>
            ),
          },
          { header: t("hourMeter"), sort: "hourMeter", kind: "number", cell: (m) => (m.hourMeter !== null ? t("hours", { n: m.hourMeter }) : null) },
          {
            header: "",
            kind: "actions",
            show: can(me, "fleet.manage"),
            cell: (m) => (
              <RowMenu label={m.code}>
                <MachineActions item={m} fields={machineFields(tf, e, { showCost: can(me, "fleet.viewCost") }, m)} />
              </RowMenu>
            ),
          },
        ]}
      />
      <Pagination page={page} total={data.total} pageSize={data.pageSize} href={(p) => serialize.fleet("/flota", { ...params, page: p })} />
    </>
  );
}
