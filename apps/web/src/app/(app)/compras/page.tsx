import { FilterLink } from "@/components/filter-link";
import { Suspense } from "react";
import { PurchaseOrderActions } from "@/components/entity-actions";
import { RowMenu } from "@/components/row-menu";
import { purchaseOrderFields } from "@/lib/entity-fields";
import { getTranslations } from "next-intl/server";
import Link from "next/link";
import { can, type Page, type PurchaseOrderSummaryDto, type SupplierDto } from "@motorops/shared";
import { CreateForm } from "@/components/create-form";
import { Forbidden, Pagination } from "@/components/list-page";
import { DateRangeFilter, SearchBox } from "@/components/url-filters";
import { listQuery } from "@/lib/list-query";
import { exportHref } from "@/lib/exports";
import { loadParams, serialize } from "@/lib/search-params";
import { PurchaseStatus } from "@/components/purchasing";
import { apiGet, getMe } from "@/lib/api.server";
import { eur, formatDate } from "@/lib/format";
import { DataTable } from "@/components/data-table";
import { ListToolbar } from "@/components/section";
import { pageTitle } from "@/i18n/metadata";
import { PurchasesHeader } from "./tabs";

export const generateMetadata = pageTitle("purchases");

export default async function PurchasesPage({ searchParams }: PageProps<"/compras">) {
  const t = await getTranslations("purchases");
  return (
    <section className="grid gap-6">
      <PurchasesHeader current="orders" />
      <Suspense fallback={<p className="text-muted-foreground">{t("loading")}</p>}>
        <Purchases searchParams={searchParams} />
      </Suspense>
    </section>
  );
}

async function Purchases({ searchParams }: Pick<PageProps<"/compras">, "searchParams">) {
  const params = await loadParams.purchases(searchParams);
  const { q, page, pendientes: open } = params;
  const me = await getMe();
  const t = await getTranslations("purchases");
  if (!can(me, "purchases.view")) return <Forbidden what="purchases" />;
  const timeZone = me.organization.timezone;
  const manage = can(me, "purchases.manage");
  const query = listQuery(params, timeZone, open ? { open: "true" } : {});
  const [data, suppliers] = await Promise.all([
    apiGet<Page<PurchaseOrderSummaryDto>>(`/purchase-orders?${query}`),
    manage ? apiGet<Page<SupplierDto>>("/suppliers?pageSize=1") : null,
  ]);

  return (
    <>
      <ListToolbar exportHref={exportHref("purchases", query)}>
        <div className="flex flex-wrap items-end gap-4">
        <SearchBox label={t("search")} placeholder={t("supplier")} />
        <FilterLink href={serialize.purchases("/compras", { ...params, page: null, pendientes: !open })} active={!!open}>
          {open ? t("showAll") : t("onlyOpen")}
        </FilterLink>
        <DateRangeFilter />
        </div>
        {manage &&
          (suppliers?.total ? (
            <CreateForm
              endpoint="/purchase-orders" schema="createPurchaseOrder"
              title={t("new")}
              openLabel={t("new")}
              successText={t("created")}
              redirectTo="/compras/{id}"
              timeZone={timeZone}
              fields={purchaseOrderFields(t, timeZone)}
            />
          ) : (
            <p className="text-sm text-muted-foreground">
              {t.rich("needSupplier", {
                link: (chunks) => (
                  <Link href="/proveedores" className="text-foreground underline underline-offset-4">
                    {chunks}
                  </Link>
                ),
              })}
            </p>
          ))}
      </ListToolbar>
      <DataTable
        rows={data.items}
        rowKey={(o) => o.id}
        empty={open ? t("noOpen") : q ? t("noMatch") : t("empty")}
        columns={[
          {
            header: t("order"),
            sort: "code",
            cell: (o) => (
              <Link href={`/compras/${o.id}`} className="font-mono underline-offset-4 hover:underline">
                {o.code}
              </Link>
            ),
          },
          { header: t("supplier"), sort: "supplier", cell: (o) => o.supplierName },
          { header: t("status"), sort: "status", cell: (o) => <PurchaseStatus status={o.status} /> },
          { header: t("lines"), kind: "number", cell: (o) => o.lineCount },
          { header: t("amount"), kind: "number", cell: (o) => eur.format(Number(o.total)) },
          { header: t("expectedAt"), className: "tabular-nums", cell: (o) => o.expectedAt && formatDate(o.expectedAt, timeZone) },
          { header: t("createdAt"), sort: "date", className: "text-muted-foreground tabular-nums", cell: (o) => formatDate(o.createdAt, timeZone) },
          {
            header: "",
            kind: "actions",
            show: manage,
            cell: (o) =>
              o.status === "DRAFT" || o.status === "SENT" ? (
                <RowMenu label={o.code}>
                  <PurchaseOrderActions item={o} timeZone={timeZone} />
                </RowMenu>
              ) : (
                " "
              ),
          },
        ]}
      />
      <Pagination page={page} total={data.total} pageSize={data.pageSize} href={(p) => serialize.purchases("/compras", { ...params, page: p })} />
    </>
  );
}
