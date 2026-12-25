import { FilterLink } from "@/components/filter-link";
import { PageTitle } from "@/components/page-title";
import { Suspense } from "react";
import { ProductActions } from "@/components/entity-actions";
import { RowMenu } from "@/components/row-menu";
import { productFields } from "@/lib/entity-fields";
import { getTranslations } from "next-intl/server";
import Link from "next/link";
import { can, type Page, type ProductDto } from "@motorops/shared";
import { CreateForm } from "@/components/create-form";
import { ImportLink } from "@/components/import-page";
import { Forbidden, Pagination } from "@/components/list-page";
import { AmountFilter, SearchBox } from "@/components/url-filters";
import { loadParams, serialize } from "@/lib/search-params";
import { listQuery } from "@/lib/list-query";
import { exportHref } from "@/lib/exports";
import { DotBadge } from "@/components/dot-badge";
import { apiGet, getMe } from "@/lib/api.server";
import { eur, formatPercent, formatQty } from "@/lib/format";
import { DataTable } from "@/components/data-table";
import { ListToolbar } from "@/components/section";
import { pageTitle } from "@/i18n/metadata";

export const generateMetadata = pageTitle("inventory");

export default async function InventoryPage({ searchParams }: PageProps<"/inventario">) {
  const t = await getTranslations("inventory");
  return (
    <section className="grid gap-6">
      <PageTitle>{t("title")}</PageTitle>
      <Suspense fallback={<p className="text-muted-foreground">{t("loading")}</p>}>
        <Inventory searchParams={searchParams} />
      </Suspense>
    </section>
  );
}

async function Inventory({ searchParams }: Pick<PageProps<"/inventario">, "searchParams">) {
  const params = await loadParams.inventory(searchParams);
  const { q, page, bajo: lowStock } = params;
  const me = await getMe();
  const t = await getTranslations("inventory");
  if (!can(me, "inventory.view")) return <Forbidden what="inventory" />;
  const manage = can(me, "inventory.manage");
  const viewCost = can(me, "inventory.viewCost");
  const query = listQuery(params, me.organization.timezone, lowStock ? { lowStock: "true" } : {});
  const data = await apiGet<Page<ProductDto>>(`/products?${query}`);

  return (
    <>
      <ListToolbar exportHref={exportHref("products", query)}>
        <div className="flex flex-wrap items-end gap-4">
        <SearchBox label={t("search")} placeholder={t("searchPlaceholder")} />
        <AmountFilter label={t("price")} />
        <FilterLink href={serialize.inventory("/inventario", { q, bajo: !lowStock })} active={!!lowStock}>
          {lowStock ? t("showAll") : t("onlyLow")}
        </FilterLink>
        {lowStock && can(me, "purchases.manage") && (
          <Link href="/compras" className="pb-2 text-sm text-link underline-offset-4 hover:underline">
            {t("order")}
          </Link>
        )}
        </div>
        {manage && <ImportLink href="/inventario/importar" />}
        {manage && (
          <CreateForm
            endpoint="/products" schema="createProduct"
            title={t("new")}
            openLabel={t("new")}
            successText={t("created")}
            redirectTo="/inventario/{id}"
            fields={productFields(t)}
          />
        )}
      </ListToolbar>
      <DataTable
        rows={data.items}
        rowKey={(p) => p.id}
        empty={lowStock ? t("noLow") : q ? t("noMatch") : t("empty")}
        columns={[
          {
            header: t("sku"),
            sort: "sku",
            cell: (p) => (
              <Link href={`/inventario/${p.id}`} className="font-mono underline-offset-4 hover:underline">
                {p.sku}
              </Link>
            ),
          },
          {
            header: t("product"),
            sort: "name",
            className: "min-w-40 whitespace-normal",
            cell: (p) => (
              <>
                <span className="font-medium">{p.name}</span>
                {!p.active && <span className="text-muted-foreground"> · {t("inactive")}</span>}
                {(p.brand || p.model) && <span className="block text-xs text-muted-foreground">{[p.brand, p.model].filter(Boolean).join(" · ")}</span>}
                {p.lowStock && (
                  <DotBadge tone="wait" className="mt-1 flex w-fit">
                    {t("belowMin")}
                  </DotBadge>
                )}
              </>
            ),
          },
          { header: t("supplier"), sort: "supplier", className: "min-w-28 whitespace-normal", cell: (p) => p.supplierName },
          { header: t("available"), kind: "number", className: (p) => (p.lowStock ? "text-signal" : undefined), cell: (p) => formatQty(p.available, p.unit) },
          { header: t("onHand"), kind: "number", cell: (p) => formatQty(p.onHand) },
          { header: t("reserved"), kind: "number", cell: (p) => formatQty(p.reserved) },
          // Cost and margin are internal: only for those who can see costs, never in a customer document.
          { header: t("costPrice"), kind: "number", show: viewCost, cell: (p) => p.costPrice && eur.format(Number(p.costPrice)) },
          { header: t("price"), kind: "number", sort: "price", cell: (p) => eur.format(Number(p.sellPrice)) },
          { header: t("margin"), kind: "number", show: viewCost, cell: (p) => p.marginPct && formatPercent(p.marginPct) },
          {
            header: "",
            kind: "actions",
            show: manage,
            cell: (p) => (
              <RowMenu label={p.sku}>
                <ProductActions item={p} />
              </RowMenu>
            ),
          },
        ]}
      />
      <Pagination page={page} total={data.total} pageSize={data.pageSize} href={(p) => serialize.inventory("/inventario", { ...params, page: p })} />
    </>
  );
}
