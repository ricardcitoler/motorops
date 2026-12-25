import { BackLink } from "@/components/back-link";
import { PageTitle } from "@/components/page-title";
import { Suspense } from "react";
import { SupplierActions } from "@/components/entity-actions";
import { RowMenu } from "@/components/row-menu";
import { getTranslations } from "next-intl/server";
import Link from "next/link";
import { can, type Page, type SupplierDto } from "@motorops/shared";
import { CreateForm } from "@/components/create-form";
import { ImportLink } from "@/components/import-page";
import { Forbidden, Pagination } from "@/components/list-page";
import { SearchBox } from "@/components/url-filters";
import { listQuery } from "@/lib/list-query";
import { exportHref } from "@/lib/exports";
import { loadParams, serialize } from "@/lib/search-params";
import { apiGet, getMe } from "@/lib/api.server";
import { supplierFields } from "@/lib/supplier-fields";
import { DataTable } from "@/components/data-table";
import { ListToolbar } from "@/components/section";
import { pageTitle } from "@/i18n/metadata";

export const generateMetadata = pageTitle("suppliers");


export default async function SuppliersPage({ searchParams }: PageProps<"/proveedores">) {
  const t = await getTranslations("suppliers");
  return (
    <section className="grid gap-6">
      <BackLink href="/compras">{t("purchases")}</BackLink>
      <PageTitle>{t("title")}</PageTitle>
      <Suspense fallback={<p className="text-muted-foreground">{t("loading")}</p>}>
        <Suppliers searchParams={searchParams} />
      </Suspense>
    </section>
  );
}

async function Suppliers({ searchParams }: Pick<PageProps<"/proveedores">, "searchParams">) {
  const params = await loadParams.list(searchParams);
  const { q, page } = params;
  const me = await getMe();
  const t = await getTranslations("suppliers");
  if (!can(me, "purchases.view")) return <Forbidden what="suppliers" />;
  const query = listQuery(params, me.organization.timezone);
  const data = await apiGet<Page<SupplierDto>>(`/suppliers?${query}`);

  return (
    <>
      <ListToolbar exportHref={exportHref("suppliers", query)}>
        <SearchBox label={t("search")} placeholder={t("searchPlaceholder")} />
        {can(me, "purchases.manage") && <ImportLink href="/proveedores/importar" />}
        {can(me, "purchases.manage") && (
          <CreateForm endpoint="/suppliers" schema="createSupplier" title={t("new")} openLabel={t("new")} successText={t("created")} redirectTo="/proveedores/{id}" fields={supplierFields(await getTranslations("supplierFields"))} />
        )}
      </ListToolbar>
      <DataTable
        rows={data.items}
        rowKey={(s) => s.id}
        empty={q ? t("noMatch") : t("empty")}
        columns={[
          {
            header: t("supplier"),
            sort: "name",
            cell: (s) => (
              <>
                <Link href={`/proveedores/${s.id}`} className="font-medium underline-offset-4 hover:underline">
                  {s.name}
                </Link>
                {!s.active && <span className="text-muted-foreground"> · {t("inactive")}</span>}
              </>
            ),
          },
          { header: t("contact"), cell: (s) => s.contactName },
          { header: t("phone"), className: "tabular-nums", cell: (s) => s.phone },
          { header: t("email"), cell: (s) => s.email },
          { header: t("leadTime"), kind: "number", cell: (s) => (s.leadTimeDays !== null ? t("days", { n: s.leadTimeDays }) : null) },
          {
            header: "",
            kind: "actions",
            show: can(me, "purchases.manage"),
            cell: (s) => (
              <RowMenu label={s.name}>
                <SupplierActions item={s} />
              </RowMenu>
            ),
          },
        ]}
      />
      <Pagination page={page} total={data.total} pageSize={data.pageSize} href={(p) => serialize.list("/proveedores", { ...params, page: p })} />
    </>
  );
}
