import { PageTitle } from "@/components/page-title";
import { Suspense } from "react";
import { CustomerActions } from "@/components/entity-actions";
import { RowMenu } from "@/components/row-menu";
import { customerFields } from "@/lib/entity-fields";
import { getTranslations } from "next-intl/server";
import Link from "next/link";
import { can, type CustomerDto, type Page } from "@motorops/shared";
import { CreateForm } from "@/components/create-form";
import { ImportLink } from "@/components/import-page";
import { Forbidden, Pagination } from "@/components/list-page";
import { SearchBox } from "@/components/url-filters";
import { listQuery } from "@/lib/list-query";
import { exportHref } from "@/lib/exports";
import { loadParams, serialize } from "@/lib/search-params";
import { apiGet, getMe } from "@/lib/api.server";
import { DataTable } from "@/components/data-table";
import { DotBadge } from "@/components/dot-badge";
import { ListToolbar } from "@/components/section";
import { pageTitle } from "@/i18n/metadata";

export const generateMetadata = pageTitle("customers");

export default async function CustomersPage({ searchParams }: PageProps<"/clientes">) {
  const t = await getTranslations("customers");
  return (
    <section className="grid gap-6">
      <PageTitle>{t("title")}</PageTitle>
      <Suspense fallback={<p className="text-muted-foreground">{t("loading")}</p>}>
        <Customers searchParams={searchParams} />
      </Suspense>
    </section>
  );
}

async function Customers({ searchParams }: Pick<PageProps<"/clientes">, "searchParams">) {
  const params = await loadParams.list(searchParams);
  const { q, page } = params;
  const me = await getMe();
  const t = await getTranslations("customers");
  if (!can(me, "customers.view")) return <Forbidden what="customers" />;
  const manage = can(me, "customers.manage");
  const query = listQuery(params, me.organization.timezone);
  const data = await apiGet<Page<CustomerDto>>(`/customers?${query}`);

  return (
    <>
      <ListToolbar exportHref={exportHref("customers", query)}>
        <SearchBox label={t("search")} placeholder={t("searchPlaceholder")} />
        {manage && <ImportLink href="/clientes/importar" />}
        {manage && (
          <CreateForm
          endpoint="/customers" schema="createCustomer"
          title={t("new")}
          openLabel={t("new")}
          successText={t("created")}
          fields={customerFields(t)}
          />
        )}
      </ListToolbar>
      <DataTable
        rows={data.items}
        rowKey={(c) => c.id}
        empty={q ? t("noMatch") : t("empty")}
        columns={[
          {
            header: t("nameShort"),
            sort: "name",
            className: "font-medium",
            cell: (c) => (
              <>
                <Link href={`/clientes/${c.id}`} className="underline-offset-4 hover:underline">
                  {c.name}
                </Link>
                {c.vehicleCount === 0 && (
                  <DotBadge tone="wait" className="ml-2">
                    {t("noVehiclesShort")}
                  </DotBadge>
                )}
              </>
            ),
          },
          { header: t("taxId"), sort: "taxId", cell: (c) => c.taxId },
          { header: t("email"), cell: (c) => c.email },
          { header: t("phone"), cell: (c) => c.phone },
          {
            header: "",
            kind: "actions",
            show: manage,
            cell: (c) => (
              <RowMenu label={c.name}>
                <CustomerActions item={c} />
              </RowMenu>
            ),
          },
        ]}
      />
      <Pagination page={page} total={data.total} pageSize={data.pageSize} href={(p) => serialize.list("/clientes", { ...params, page: p })} />
    </>
  );
}
