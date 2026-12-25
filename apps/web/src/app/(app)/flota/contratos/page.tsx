import { PageTitle } from "@/components/page-title";
import { Suspense } from "react";
import { ActionButton } from "@/components/actions";
import { CreateForm } from "@/components/create-form";
import { fleetEnums, newContractFields } from "@/lib/fleet-fields";
import { getTranslations } from "next-intl/server";
import { can, CONTRACT_STATUSES, CONTRACT_TYPES, dateInZone, type ContractDto, type InstallmentDto, type Page } from "@motorops/shared";
import { FleetContractsTable } from "@/components/fleet-contracts-table";
import { Forbidden, Pagination } from "@/components/list-page";
import { QuerySelect, SearchBox } from "@/components/url-filters";
import { ListToolbar } from "@/components/section";
import { pageTitle } from "@/i18n/metadata";
import { apiGet, getMe } from "@/lib/api.server";
import { listQuery } from "@/lib/list-query";
import { exportHref } from "@/lib/exports";
import { loadParams, serialize } from "@/lib/search-params";
import { FleetTabs } from "../tabs";

export const generateMetadata = pageTitle("fleetContracts");

export default async function FleetContractsPage({ searchParams }: PageProps<"/flota/contratos">) {
  const t = await getTranslations("fleet");
  return (
    <section className="grid gap-6">
      <PageTitle>{t("title")}</PageTitle>
      <FleetTabs current="contracts" />
      <Suspense fallback={<p className="text-muted-foreground">{t("loading")}</p>}>
        <Contracts searchParams={searchParams} />
      </Suspense>
    </section>
  );
}

async function Contracts({ searchParams }: Pick<PageProps<"/flota/contratos">, "searchParams">) {
  const params = await loadParams.fleetContracts(searchParams);
  const { q, page, tipo, estado } = params;
  const me = await getMe();
  const [t, te] = await Promise.all([getTranslations("fleetContracts"), getTranslations("enums")]);
  if (!can(me, "fleet.viewContracts")) return <Forbidden what="fleet" />;
  const [tm, tf, e] = await Promise.all([getTranslations("fleet"), getTranslations("fleetFields"), fleetEnums()]);
  const timeZone = me.organization.timezone;
  const today = dateInZone(new Date(), timeZone);
  const manage = can(me, "fleet.contracts");
  const filters = {
    ...(tipo && { type: tipo }),
    ...(estado === "vencen" ? { endingWithinDays: "30" } : estado ? { status: estado } : {}),
  };
  const query = listQuery(params, timeZone, filters);
  const [data, due, ti] = await Promise.all([
    apiGet<Page<ContractDto>>(`/fleet/contracts?${query}`),
    can(me, "invoices.manage") ? apiGet<InstallmentDto[]>("/contract-installments") : [],
    getTranslations("installments"),
  ]);

  return (
    <>
      <ListToolbar exportHref={exportHref("contracts", query)}>
      <div className="flex flex-wrap items-end gap-3">
        <SearchBox label={t("search")} placeholder={t("searchPlaceholder")} />
        <QuerySelect param="tipo" label={t("type")} defaultValue="" options={[{ value: "", label: t("allTypes") }, ...CONTRACT_TYPES.map((c) => ({ value: c, label: te(`contractType.${c}`) }))]} />
        <QuerySelect
          param="estado"
          label={t("status")}
          defaultValue=""
          options={[
            { value: "", label: t("allStatuses") },
            ...CONTRACT_STATUSES.map((s) => ({ value: s, label: te(`contractStatus.${s}`) })),
            { value: "vencen", label: t("ending") },
          ]}
        />
      </div>
      <div className="flex flex-wrap gap-2">
      {due.length > 0 && (
        <ActionButton
          method="POST"
          path="/contract-installments/invoices/all"
          label={ti("billAll", { n: due.length })}
          icon="file"
          confirmText={ti("billAllConfirm", { n: due.length })}
          successText={ti("billedAll")}
          redirectTo="/facturas?estado=borradores"
        />
      )}
      {manage && (
        <CreateForm
          endpoint="/fleet/contracts"
          schema="createContract"
          title={tm("newContract")}
          openLabel={tm("newContract")}
          successText={tm("contractCreated")}
          redirectTo="/flota/contratos/{id}"
          fields={newContractFields(tf, e, null, today)}
        />
      )}
      </div>
      </ListToolbar>
      <FleetContractsTable
        contracts={data.items}
        manage={manage}
        today={today}
        empty={q || tipo || estado ? t("noMatch") : t("empty")}
      />
      <Pagination page={page} total={data.total} pageSize={data.pageSize} href={(p) => serialize.fleetContracts("/flota/contratos", { ...params, page: p })} />
    </>
  );
}
