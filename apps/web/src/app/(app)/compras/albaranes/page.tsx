import { FilterLink } from "@/components/filter-link";
import { Suspense } from "react";
import { getTranslations } from "next-intl/server";
import { can, dateInZone, type DeliveryNoteSummaryDto, type Page } from "@motorops/shared";
import { DeliveryNoteForm } from "@/components/delivery-note-form";
import { DeliveryNotesTable } from "@/components/delivery-notes-table";
import { DeliveryNoteActions } from "@/components/entity-actions";
import { Forbidden, Pagination } from "@/components/list-page";
import { RowMenu } from "@/components/row-menu";
import { ListToolbar } from "@/components/section";
import { DateRangeFilter, SearchBox } from "@/components/url-filters";
import { pageTitle } from "@/i18n/metadata";
import { apiGet, getMe } from "@/lib/api.server";
import { exportHref } from "@/lib/exports";
import { listQuery } from "@/lib/list-query";
import { loadParams, serialize } from "@/lib/search-params";
import { PurchasesHeader } from "../tabs";

export const generateMetadata = pageTitle("deliveryNotes");

export default async function DeliveryNotesPage({ searchParams }: PageProps<"/compras/albaranes">) {
  const t = await getTranslations("deliveryNotes");
  return (
    <section className="grid gap-6">
      <PurchasesHeader current="notes" />
      <Suspense fallback={<p className="text-muted-foreground">{t("loading")}</p>}>
        <DeliveryNotes searchParams={searchParams} />
      </Suspense>
    </section>
  );
}

async function DeliveryNotes({ searchParams }: Pick<PageProps<"/compras/albaranes">, "searchParams">) {
  const params = await loadParams.deliveryNotes(searchParams);
  const { q, page, sinFacturar, desde, hasta } = params;
  const me = await getMe();
  const t = await getTranslations("deliveryNotes");
  if (!can(me, "purchases.view")) return <Forbidden what="purchases" />;
  const timeZone = me.organization.timezone;
  const manage = can(me, "purchases.manage");
  const query = listQuery(params, timeZone, sinFacturar ? { uninvoiced: "true" } : {});
  const data = await apiGet<Page<DeliveryNoteSummaryDto>>(`/delivery-notes?${query}`);

  return (
    <>
      <ListToolbar exportHref={exportHref("deliveryNotes", query)}>
        <div className="flex flex-wrap items-end gap-4">
          <SearchBox label={t("search")} placeholder={t("searchPlaceholder")} />
          <FilterLink href={serialize.deliveryNotes("/compras/albaranes", { ...params, page: null, sinFacturar: !sinFacturar })} active={!!sinFacturar}>
            {sinFacturar ? t("showAll") : t("onlyUninvoiced")}
          </FilterLink>
          <DateRangeFilter />
        </div>
        {manage && <DeliveryNoteForm today={dateInZone(new Date(), timeZone)} />}
      </ListToolbar>
      <DeliveryNotesTable
        notes={data.items}
        sortable
        empty={q || sinFacturar || desde || hasta ? t("noMatch") : t("empty")}
        actions={
          manage
            ? (n) => (
                <RowMenu label={n.code}>
                  <DeliveryNoteActions item={n} />
                </RowMenu>
              )
            : undefined
        }
      />
      <Pagination page={page} total={data.total} pageSize={data.pageSize} href={(p) => serialize.deliveryNotes("/compras/albaranes", { ...params, page: p })} />
    </>
  );
}
