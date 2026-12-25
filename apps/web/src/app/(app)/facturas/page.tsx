import { FilterLink } from "@/components/filter-link";
import { Suspense } from "react";
import { CreateForm } from "@/components/create-form";
import { getTranslations } from "next-intl/server";
import { can, type BillingChainDto, dateInZone, quarterOf, type InvoiceSummaryDto, type Page } from "@motorops/shared";
import { DotBadge } from "@/components/dot-badge";
import { InvoicesTable } from "@/components/invoices-table";
import { Forbidden, Pagination } from "@/components/list-page";
import { AdvisorExport } from "@/components/advisor-export";
import { AmountFilter, DateRangeFilter, SearchBox } from "@/components/url-filters";
import { listQuery } from "@/lib/list-query";
import { exportHref } from "@/lib/exports";
import { ListToolbar } from "@/components/section";
import { loadParams, serialize } from "@/lib/search-params";
import { apiGet, getMe } from "@/lib/api.server";
import { pageTitle } from "@/i18n/metadata";
import { InvoicesHeader } from "./tabs";

export const generateMetadata = pageTitle("invoices");

export default async function InvoicesPage({ searchParams }: PageProps<"/facturas">) {
  const t = await getTranslations("invoices");
  return (
    <section className="grid gap-6">
      <InvoicesHeader current="invoices" />
      <Suspense fallback={<p className="text-muted-foreground">{t("loading")}</p>}>
        <Invoices searchParams={searchParams} />
      </Suspense>
    </section>
  );
}

async function Invoices({ searchParams }: Pick<PageProps<"/facturas">, "searchParams">) {
  const params = await loadParams.invoices(searchParams);
  const { q, page, estado } = params;
  const drafts = estado === "borradores";
  const me = await getMe();
  const t = await getTranslations("invoices");
  if (!can(me, "billing.view")) return <Forbidden what="invoices" />;
  const query = listQuery(params, me.organization.timezone, drafts ? { status: "DRAFT" } : {});
  const [data, chain] = await Promise.all([
    apiGet<Page<InvoiceSummaryDto>>(`/invoices?${query}`),
    apiGet<BillingChainDto>("/verifactu/chain"),
  ]);
  const timeZone = me.organization.timezone;
  const manage = can(me, "invoices.manage");

  return (
    <>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-muted-foreground">
        <p>{t("hint")}</p>
        {chain.records > 0 && (
          <DotBadge tone={chain.brokenAt ? "error" : "done"}>
            {chain.brokenAt
              ? t("chainBroken", { sequence: chain.brokenAt.sequence, invoice: chain.brokenAt.invoiceNumber })
              : t("chainOk", { records: chain.records })}
          </DotBadge>
        )}
      </div>
      <ListToolbar exportHref={exportHref("invoices", query)}>
      <div className="flex flex-wrap items-end gap-4">
        <SearchBox label={t("search")} placeholder={t("searchPlaceholder")} />
        <FilterLink href={serialize.invoices("/facturas", { ...params, page: null, estado: drafts ? null : "borradores" })} active={!!drafts}>
          {drafts ? t("showAll") : t("onlyDrafts")}
        </FilterLink>
        <DateRangeFilter />
        <AmountFilter label={t("total")} />
      </div>
      <AdvisorExport quarters={Array.from({ length: 8 }, (_, i) => quarterOf(dateInZone(new Date(), timeZone), -i))} />
      {manage && (
        <CreateForm
          endpoint="/invoices"
          schema="createInvoice"
          title={t("new")}
          openLabel={t("new")}
          successText={t("created")}
          redirectTo="/facturas/{id}"
          fields={[{ name: "customerId", label: t("customer"), type: "picker", picker: "customer", required: true, hint: t("newHint") }]}
        />
      )}
      </ListToolbar>
      <InvoicesTable items={data.items} timeZone={timeZone} manage={manage} empty={q || drafts ? t("noMatch") : t("empty")} />
      <Pagination page={page} total={data.total} pageSize={data.pageSize} href={(p) => serialize.invoices("/facturas", { ...params, page: p })} />
    </>
  );
}
