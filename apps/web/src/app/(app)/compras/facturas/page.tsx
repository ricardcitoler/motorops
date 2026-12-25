import { Suspense } from "react";
import { getTranslations } from "next-intl/server";
import Link from "next/link";
import { can, dateInZone, type Page, type PayablesSummaryDto, type SupplierInvoiceSummaryDto } from "@motorops/shared";
import { CreateForm } from "@/components/create-form";
import { Forbidden, Pagination } from "@/components/list-page";
import { Fact, Facts, ListToolbar } from "@/components/section";
import { SupplierInvoicesTable } from "@/components/supplier-invoices-table";
import { AmountFilter, DateRangeFilter, QuerySelect, SearchBox } from "@/components/url-filters";
import { pageTitle } from "@/i18n/metadata";
import { apiGet, getMe } from "@/lib/api.server";
import { supplierInvoiceFields } from "@/lib/entity-fields";
import { exportHref } from "@/lib/exports";
import { eur } from "@/lib/format";
import { listQuery } from "@/lib/list-query";
import { loadParams, serialize } from "@/lib/search-params";
import { PurchasesHeader } from "../tabs";

export const generateMetadata = pageTitle("supplierInvoices");

export default async function SupplierInvoicesPage({ searchParams }: PageProps<"/compras/facturas">) {
  const t = await getTranslations("supplierInvoices");
  return (
    <section className="grid gap-6">
      <PurchasesHeader current="invoices" />
      <Suspense fallback={<p className="text-muted-foreground">{t("loading")}</p>}>
        <SupplierInvoices searchParams={searchParams} />
      </Suspense>
    </section>
  );
}

const STATUS = { pendientes: { pending: "true" }, borradores: { status: "DRAFT" } };

async function SupplierInvoices({ searchParams }: Pick<PageProps<"/compras/facturas">, "searchParams">) {
  const params = await loadParams.supplierInvoices(searchParams);
  const { q, page, estado, desde, hasta, min, max } = params;
  const me = await getMe();
  const t = await getTranslations("supplierInvoices");
  if (!can(me, "purchases.view")) return <Forbidden what="purchases" />;
  const timeZone = me.organization.timezone;
  const manage = can(me, "payables.manage");
  const query = listQuery(params, timeZone, estado ? STATUS[estado] : {});
  const [data, summary] = await Promise.all([
    apiGet<Page<SupplierInvoiceSummaryDto>>(`/supplier-invoices?${query}`),
    apiGet<PayablesSummaryDto>("/supplier-invoices/summary"),
  ]);
  const filtered = q || estado || desde || hasta || min !== null || max !== null;

  return (
    <>
      <Facts className="sm:grid-cols-3">
        <Fact label={t("pendingTotal")}>
          <span className="text-lg font-medium">{eur.format(Number(summary.pending))}</span>
        </Fact>
        <Fact label={t("overdueTotal")}>
          <span className={summary.overdueCount ? "text-lg font-medium text-destructive" : "text-lg font-medium"}>{eur.format(Number(summary.overdue))}</span>
          <span className="block text-xs text-muted-foreground">{t("overdueCount", { n: summary.overdueCount })}</span>
        </Fact>
        <Fact label={t("uninvoicedNotes")}>
          <Link href={serialize.deliveryNotes("/compras/albaranes", { sinFacturar: true })} className="text-lg font-medium underline-offset-4 hover:underline">
            {summary.uninvoicedNotes}
          </Link>
        </Fact>
      </Facts>
      <ListToolbar exportHref={exportHref("supplierInvoices", query)}>
        <div className="flex flex-wrap items-end gap-4">
          <SearchBox label={t("search")} placeholder={t("searchPlaceholder")} />
          <QuerySelect
            param="estado"
            label={t("status")}
            defaultValue=""
            options={[
              { value: "", label: t("filterAll") },
              { value: "pendientes", label: t("filterPending") },
              { value: "borradores", label: t("filterDrafts") },
            ]}
          />
          <DateRangeFilter />
          <AmountFilter label={t("total")} />
        </div>
        {manage && (
          <CreateForm
            endpoint="/supplier-invoices"
            schema="createSupplierInvoice"
            title={t("new")}
            openLabel={t("new")}
            successText={t("created")}
            redirectTo="/compras/facturas/{id}"
            fields={supplierInvoiceFields(t, dateInZone(new Date(), timeZone))}
          />
        )}
      </ListToolbar>
      <SupplierInvoicesTable invoices={data.items} sortable manage={manage} empty={filtered ? t("noMatch") : t("empty")} />
      <Pagination page={page} total={data.total} pageSize={data.pageSize} href={(p) => serialize.supplierInvoices("/compras/facturas", { ...params, page: p })} />
    </>
  );
}
