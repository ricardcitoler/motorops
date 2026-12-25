import { Suspense } from "react";
import { getTranslations } from "next-intl/server";
import { can, dateInZone, MACHINE_OFFER_STATUSES, type MachineOfferSummaryDto, type Page } from "@motorops/shared";
import { CreateForm } from "@/components/create-form";
import { Forbidden, Pagination } from "@/components/list-page";
import { OffersTable } from "@/components/machine-offers";
import { PageTitle } from "@/components/page-title";
import { ListToolbar } from "@/components/section";
import { QuerySelect, SearchBox } from "@/components/url-filters";
import { pageTitle } from "@/i18n/metadata";
import { apiGet, getMe } from "@/lib/api.server";
import { exportHref } from "@/lib/exports";
import { listQuery } from "@/lib/list-query";
import { newOfferFields } from "@/lib/offer-fields";
import { loadParams, serialize } from "@/lib/search-params";

export const generateMetadata = pageTitle("offers");

export default async function OffersPage({ searchParams }: PageProps<"/ofertas">) {
  const t = await getTranslations("offers");
  return (
    <section className="grid gap-6">
      <PageTitle>{t("title")}</PageTitle>
      <Suspense fallback={<p className="text-muted-foreground">{t("loading")}</p>}>
        <Offers searchParams={searchParams} />
      </Suspense>
    </section>
  );
}

async function Offers({ searchParams }: Pick<PageProps<"/ofertas">, "searchParams">) {
  const params = await loadParams.offers(searchParams);
  const { q, page, estado } = params;
  const me = await getMe();
  if (!can(me, "offers.view")) return <Forbidden what="offers" />;
  const [t, te] = await Promise.all([getTranslations("offers"), getTranslations("enums")]);
  const timeZone = me.organization.timezone;
  const today = dateInZone(new Date(), timeZone);
  const query = listQuery(params, timeZone, estado === "llamar" ? { due: "true" } : estado ? { status: estado } : {});
  const data = await apiGet<Page<MachineOfferSummaryDto>>(`/machine-offers?${query}`);
  const manage = can(me, "offers.manage");
  return (
    <>
      <ListToolbar exportHref={exportHref("offers", query)}>
        <div className="flex flex-wrap items-end gap-3">
          <SearchBox label={t("search")} placeholder={t("searchPlaceholder")} />
          <QuerySelect
            param="estado"
            label={t("status")}
            defaultValue=""
            options={[{ value: "", label: t("allStatuses") }, { value: "llamar", label: t("due") }, ...MACHINE_OFFER_STATUSES.map((s) => ({ value: s, label: te(`machineOfferStatus.${s}`) }))]}
          />
        </div>
        {manage && (
          <CreateForm
            endpoint="/machine-offers"
            schema="createMachineOffer"
            title={t("new")}
            openLabel={t("new")}
            successText={t("created")}
            redirectTo="/ofertas/{id}"
            fields={newOfferFields(t, te as unknown as (key: string) => string, today)}
          />
        )}
      </ListToolbar>
      <OffersTable offers={data.items} manage={manage} today={today} empty={q || estado ? t("noMatch") : t("empty")} />
      <Pagination page={page} total={data.total} pageSize={data.pageSize} href={(p) => serialize.offers("/ofertas", { ...params, page: p })} />
    </>
  );
}
