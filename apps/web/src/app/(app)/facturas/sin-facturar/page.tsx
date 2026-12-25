import Link from "next/link";
import { Suspense } from "react";
import { getTranslations } from "next-intl/server";
import { can, type Page, type UninvoicedJobDto } from "@motorops/shared";
import { ActionButton } from "@/components/actions";
import { NoChargeForm } from "@/components/no-charge-form";
import { DataTable } from "@/components/data-table";
import { DotBadge } from "@/components/dot-badge";
import { FilterLink } from "@/components/filter-link";
import { Forbidden, Pagination } from "@/components/list-page";
import { Plate } from "@/components/plate";
import { RowMenu } from "@/components/row-menu";
import { ListToolbar } from "@/components/section";
import { SearchBox } from "@/components/url-filters";
import { pageTitle } from "@/i18n/metadata";
import { apiGet, getMe } from "@/lib/api.server";
import { exportHref } from "@/lib/exports";
import { eur, formatDate } from "@/lib/format";
import { listQuery } from "@/lib/list-query";
import { loadParams, serialize } from "@/lib/search-params";
import { InvoicesHeader } from "../tabs";

export const generateMetadata = pageTitle("uninvoiced");

const PATH = "/facturas/sin-facturar";

export default async function UninvoicedPage({ searchParams }: PageProps<"/facturas/sin-facturar">) {
  const t = await getTranslations("uninvoiced");
  return (
    <section className="grid gap-6">
      <InvoicesHeader current="uninvoiced" />
      <Suspense fallback={<p className="text-muted-foreground">{t("loading")}</p>}>
        <Uninvoiced searchParams={searchParams} />
      </Suspense>
    </section>
  );
}

async function Uninvoiced({ searchParams }: Pick<PageProps<"/facturas/sin-facturar">, "searchParams">) {
  const params = await loadParams.uninvoiced(searchParams);
  const { q, page, noSeCobran } = params;
  const [me, t, tw] = await Promise.all([getMe(), getTranslations("uninvoiced"), getTranslations("workOrdersTable")]);
  if (!can(me, "billing.view")) return <Forbidden what="invoices" />;
  const timeZone = me.organization.timezone;
  const manage = can(me, "invoices.manage");
  const query = listQuery(params, timeZone, noSeCobran ? { noCharge: "true" } : {});
  const data = await apiGet<Page<UninvoicedJobDto>>(`/invoices/uninvoiced?${query}`);

  return (
    <>
      <p className="text-sm text-muted-foreground">{t(noSeCobran ? "noChargeHint" : "hint")}</p>
      <ListToolbar exportHref={exportHref("uninvoiced", query)}>
        <div className="flex flex-wrap items-end gap-4">
          <SearchBox label={t("search")} placeholder={t("searchPlaceholder")} />
          <FilterLink href={serialize.uninvoiced(PATH, { ...params, page: null, noSeCobran: !noSeCobran })} active={noSeCobran}>
            {t("noChargeFilter")}
          </FilterLink>
        </div>
      </ListToolbar>
      <DataTable
        rows={data.items}
        rowKey={(w) => w.id}
        empty={q ? t("noMatch") : t(noSeCobran ? "noChargeEmpty" : "empty")}
        columns={[
          {
            header: tw("code"),
            sort: "code",
            cell: (w) => (
              <Link href={`/ordenes/${w.id}`} className="font-mono underline-offset-4 hover:underline">
                {w.code}
              </Link>
            ),
          },
          { header: tw("customer"), sort: "customer", className: "font-medium", cell: (w) => w.customerName },
          {
            header: tw("vehicle"),
            cell: (w) => (
              <span className="grid justify-items-start gap-1">
                <Plate plate={w.plate} serial={w.serial} />
                <span className="text-muted-foreground">{w.vehicleLabel}</span>
              </span>
            ),
          },
          { header: t("finishedAt"), className: "tabular-nums", cell: (w) => w.finishedAt && formatDate(w.finishedAt, timeZone) },
          {
            header: t("vehicleState"),
            show: !noSeCobran,
            // They have already taken it: charging for it is more urgent.
            cell: (w) => <DotBadge tone={w.delivered ? "wait" : "idle"}>{t(w.delivered ? "delivered" : "inWorkshop")}</DotBadge>,
          },
          { header: t("reason"), show: noSeCobran, className: "whitespace-normal", cell: (w) => w.noChargeReason },
          { header: t("total"), kind: "number", cell: (w) => eur.format(Number(w.total)) },
          {
            header: "",
            kind: "actions",
            show: manage,
            cell: (w) => (
              <RowMenu label={w.code}>
                <ActionButton method="POST" path={`/work-orders/${w.id}/invoices`} label={t("prepareInvoice")} icon="file" redirectTo="/facturas/{id}" />
                {noSeCobran ? (
                  <ActionButton method="DELETE" path={`/work-orders/${w.id}/no-charge`} label={t("charge")} icon="restore" />
                ) : (
                  <NoChargeForm id={w.id} />
                )}
              </RowMenu>
            ),
          },
        ]}
      />
      <Pagination page={page} total={data.total} pageSize={data.pageSize} href={(p) => serialize.uninvoiced(PATH, { ...params, page: p })} />
    </>
  );
}
