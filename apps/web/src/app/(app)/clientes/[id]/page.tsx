import { BackLink } from "@/components/back-link";
import { PageTitle } from "@/components/page-title";
import { Suspense } from "react";
import { CustomerActions } from "@/components/entity-actions";
import { vehicleFields } from "@/lib/entity-fields";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { can, CHANNELS, NOTIFICATION_LOCALES, type ContractDto, type CustomerAccountDto, type CustomerCommunicationsDto, type CustomerDto, type InvoiceSummaryDto, type MachineOfferSummaryDto, type MessageDeliveryDto, type Page, type VehicleDto, type WorkOrderSummaryDto, dateInZone } from "@motorops/shared";
import { CreateForm } from "@/components/create-form";
import { Forbidden, Pagination } from "@/components/list-page";
import { ActionButton } from "@/components/actions";
import { EmptyState } from "@/components/empty-state";
import { FleetContractsTable } from "@/components/fleet-contracts-table";
import { InvoicesTable } from "@/components/invoices-table";
import { WorkOrdersTable } from "@/components/work-orders";
import { eur } from "@/lib/format";
import { newOfferFields } from "@/lib/offer-fields";
import { OffersTable } from "@/components/machine-offers";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { TriangleAlert } from "lucide-react";
import { VehiclesTable } from "@/components/vehicles-table";
import { LinkVehicle } from "@/components/link-vehicle";
import { DeliveriesTable } from "@/components/deliveries";
import { ConsentMatrix, RuleOverrideSelect } from "@/components/notifications";
import { TabNav } from "@/components/tab-nav";
import { Fact, Facts, SectionTitle } from "@/components/section";
import { loadParams, serialize } from "@/lib/search-params";
import { apiGet, ApiError, getMe } from "@/lib/api.server";
import { pageTitle } from "@/i18n/metadata";

export const generateMetadata = pageTitle("customer");

export default async function CustomerPage({ params, searchParams }: PageProps<"/clientes/[id]">) {
  const t = await getTranslations("customers");
  return (
    <section className="grid gap-6">
      <BackLink href="/clientes">{t("title")}</BackLink>
      <Suspense fallback={<p className="text-muted-foreground">{t("loadingOne")}</p>}>
        <Customer params={params} searchParams={searchParams} />
      </Suspense>
    </section>
  );
}

async function Customer({ params, searchParams }: PageProps<"/clientes/[id]">) {
  const { id } = await params;
  const { pestana, page } = await loadParams.customer(searchParams);
  const me = await getMe();
  const t = await getTranslations("customers");
  if (!can(me, "customers.view")) return <Forbidden what="customers" />;
  const v = await getTranslations("vehicles");

  let customer: CustomerDto;
  try {
    customer = await apiGet<CustomerDto>(`/customers/${encodeURIComponent(id)}`);
  } catch (error) {
    if (error instanceof ApiError && (error.status === 404 || error.status === 400)) notFound();
    throw error;
  }
  const path = `/clientes/${customer.id}`;
  const tabs = [
    { key: "datos", label: t("tabDetails"), show: true },
    { key: "ordenes", label: t("tabWorkOrders"), show: can(me, "workOrders.view") },
    { key: "facturas", label: t("tabInvoices"), show: can(me, "billing.view") },
    { key: "contratos", label: t("tabContracts"), show: can(me, "fleet.viewContracts") },
    { key: "ofertas", label: t("tabOffers"), show: can(me, "offers.view") },
    { key: "comunicaciones", label: t("tabCommunications"), show: can(me, "notifications.view") },
  ].filter((x) => x.show) as { key: typeof pestana; label: string }[];
  const tab = tabs.some((x) => x.key === pestana) ? pestana : "datos";
  const account = can(me, "billing.view") && (tab === "datos" || tab === "facturas") ? await apiGet<CustomerAccountDto>(`/customers/${customer.id}/account`) : null;
  const vehicles = tab === "datos" && can(me, "vehicles.view")
    ? await apiGet<Page<VehicleDto>>(`/vehicles?${new URLSearchParams({ customerId: id, pageSize: "100" })}`)
    : null;

  const details: [string, string | null][] = [
    [t("taxId"), customer.taxId],
    [t("email"), customer.email],
    [t("phone"), customer.phone],
    [t("billingAddress"), customer.billingAddress],
  ];

  return (
    <>
      <PageTitle>{customer.name}</PageTitle>
      {can(me, "customers.manage") && (
        <div className="flex flex-wrap items-start gap-3">
          <CustomerActions item={customer} detail />
        </div>
      )}
      {tabs.length > 1 && (
        <TabNav label={t("title")} tabs={tabs.map((x) => ({ href: serialize.customer(path, { pestana: x.key }), label: x.label, active: tab === x.key }))} />
      )}
      {account && (
        <p className={Number(account.pending) ? "text-signal" : "text-muted-foreground"}>
          {Number(account.pending) ? t("owes", { amount: eur.format(Number(account.pending)), n: account.pendingCount }) : t("owesNothing")}
          {Number(account.overdue) > 0 && <span className="text-destructive"> · {t("overdue", { amount: eur.format(Number(account.overdue)) })}</span>}
        </p>
      )}
      {tab === "datos" && (
        <Facts>
          {details.map(([label, value]) => (
            <Fact key={label} label={label}>{value ?? "—"}</Fact>
          ))}
        </Facts>
      )}
      {tab === "ordenes" && <WorkOrders id={customer.id} page={page} path={path} />}
      {tab === "facturas" && <Invoices id={customer.id} page={page} path={path} />}
      {tab === "contratos" && <Contracts id={customer.id} page={page} path={path} />}
      {tab === "ofertas" && <Offers id={customer.id} page={page} path={path} />}
      {tab === "comunicaciones" && <Communications customer={customer} />}
      {vehicles && (
        <div className="grid gap-4">
          <SectionTitle>{v("title")}</SectionTitle>
          {can(me, "vehicles.manage") && (
            <div className="flex flex-wrap items-start gap-2">
            <CreateForm
              endpoint="/vehicles" schema="createVehicle"
              extra={{ customerId: customer.id }}
              title={v("new")}
              openLabel={v("add")}
              successText={v("added")}
              fields={vehicleFields(v, undefined, false)}
            />
            <CreateForm
              endpoint="/vehicles" schema="createVehicle"
              extra={{ customerId: customer.id, kind: "MACHINE" }}
              title={v("newMachine")}
              openLabel={v("addMachine")}
              openVariant="outline"
              successText={v("machineAdded")}
              fields={vehicleFields(v, undefined, false, true)}
            />
            <LinkVehicle customerId={customer.id} customerName={customer.name} />
            </div>
          )}
          {vehicles.items.length === 0 ? (
            <Alert className="max-w-xl">
              <TriangleAlert strokeWidth={1.5} aria-hidden />
              <AlertDescription>{t("noVehicles")}</AlertDescription>
            </Alert>
          ) : (
            <VehiclesTable vehicles={vehicles.items} showCustomer={false} />
          )}
        </div>
      )}
    </>
  );
}

type TabProps = { id: string; page: number; path: string };
const PAGE_SIZE = "20";

async function WorkOrders({ id, page, path }: TabProps) {
  const [me, t] = await Promise.all([getMe(), getTranslations("customers")]);
  const data = await apiGet<Page<WorkOrderSummaryDto>>(`/work-orders?${new URLSearchParams({ customerId: id, page: String(page), pageSize: PAGE_SIZE })}`);
  if (!data.total) return <EmptyState>{t("noWorkOrders")}</EmptyState>;
  return (
    <>
      <WorkOrdersTable items={data.items} timeZone={me.organization.timezone} showCustomer={false} manage={can(me, "workOrders.manage")} />
      <Pagination page={page} total={data.total} pageSize={data.pageSize} href={(p) => serialize.customer(path, { pestana: "ordenes", page: p })} />
    </>
  );
}

async function Invoices({ id, page, path }: TabProps) {
  const [me, t, i] = await Promise.all([getMe(), getTranslations("customers"), getTranslations("invoices")]);
  const manage = can(me, "invoices.manage");
  const data = await apiGet<Page<InvoiceSummaryDto>>(`/invoices?${new URLSearchParams({ customerId: id, page: String(page), pageSize: PAGE_SIZE })}`);
  return (
    <>
      {manage && (
        <div>
          <ActionButton method="POST" path="/invoices" body={{ customerId: id }} label={i("new")} icon="plus" redirectTo="/facturas/{id}" successText={i("created")} />
        </div>
      )}
      <InvoicesTable items={data.items} timeZone={me.organization.timezone} manage={manage} empty={t("noInvoices")} showCustomer={false} />
      <Pagination page={page} total={data.total} pageSize={data.pageSize} href={(p) => serialize.customer(path, { pestana: "facturas", page: p })} />
    </>
  );
}

async function Contracts({ id, page, path }: TabProps) {
  const [me, t] = await Promise.all([getMe(), getTranslations("customers")]);
  const data = await apiGet<Page<ContractDto>>(`/fleet/contracts?${new URLSearchParams({ customerId: id, page: String(page), pageSize: PAGE_SIZE })}`);
  return (
    <>
      <FleetContractsTable contracts={data.items} manage={can(me, "fleet.contracts")} today={dateInZone(new Date(), me.organization.timezone)} empty={t("noContracts")} showCustomer={false} />
      <Pagination page={page} total={data.total} pageSize={data.pageSize} href={(p) => serialize.customer(path, { pestana: "contratos", page: p })} />
    </>
  );
}

async function Offers({ id, page, path }: TabProps) {
  const [me, t, to, te] = await Promise.all([getMe(), getTranslations("customers"), getTranslations("offers"), getTranslations("enums")]);
  const manage = can(me, "offers.manage");
  const today = dateInZone(new Date(), me.organization.timezone);
  const data = await apiGet<Page<MachineOfferSummaryDto>>(`/machine-offers?${new URLSearchParams({ customerId: id, page: String(page), pageSize: PAGE_SIZE })}`);
  return (
    <>
      {manage && (
        <div>
          <CreateForm
            endpoint="/machine-offers"
            schema="createMachineOffer"
            extra={{ customerId: id }}
            title={to("new")}
            openLabel={to("new")}
            successText={to("created")}
            redirectTo="/ofertas/{id}"
            fields={newOfferFields(to, te as unknown as (key: string) => string, today, { customer: true })}
          />
        </div>
      )}
      <OffersTable offers={data.items} manage={manage} today={today} empty={t("noOffers")} showCustomer={false} />
      <Pagination page={page} total={data.total} pageSize={data.pageSize} href={(p) => serialize.customer(path, { pestana: "ofertas", page: p })} />
    </>
  );
}

async function Communications({ customer }: { customer: CustomerDto }) {
  const me = await getMe();
  const t = await getTranslations("notifications");
  const enums = await getTranslations("enums");
  const tz = me.organization.timezone;
  const [comms, deliveries] = await Promise.all([
    apiGet<CustomerCommunicationsDto>(`/customers/${customer.id}/communications`),
    apiGet<Page<MessageDeliveryDto>>(`/message-deliveries?${new URLSearchParams({ customerId: customer.id, pageSize: "50" })}`),
  ]);
  const canConsent = can(me, "notifications.consent");

  return (
    <div className="grid gap-8">
      <div className="grid gap-3">
        <SectionTitle>{t("preferences")}</SectionTitle>
        <Facts>
          <Fact label={t("preferredChannel")}>{comms.preferredChannel ? enums(`channel.${comms.preferredChannel}`) : t("ruleDefault")}</Fact>
          <Fact label={t("customerLocale")}>{enums(`notificationLocale.${comms.locale}`)}</Fact>
        </Facts>
        {can(me, "customers.manage") && (
          <CreateForm
            method="PATCH"
            endpoint={`/customers/${customer.id}`}
            schema="updateCustomer"
            title={t("preferencesTitle")}
            openLabel={t("editPreferences")}
            openVariant="outline"
            successText={t("preferencesSaved")}
            fields={[
              {
                name: "preferredChannel",
                label: t("preferredChannel"),
                type: "select",
                defaultValue: comms.preferredChannel ?? "",
                options: [{ value: "", label: t("ruleDefault") }, ...CHANNELS.map((c) => ({ value: c, label: enums(`channel.${c}`) }))],
              },
              { name: "locale", label: t("customerLocale"), type: "select", required: true, defaultValue: comms.locale, options: NOTIFICATION_LOCALES.map((l) => ({ value: l, label: enums(`notificationLocale.${l}`) })) },
            ]}
          />
        )}
      </div>
      <div className="grid gap-3">
        <SectionTitle>{t("consents")}</SectionTitle>
        <p className="max-w-2xl text-sm text-muted-foreground">{t("consentsHint")}</p>
        <ConsentMatrix customerId={customer.id} consents={comms.consents} canEdit={canConsent} timeZone={tz} />
      </div>
      <div className="grid gap-3">
        <SectionTitle>{t("overrides")}</SectionTitle>
        <p className="max-w-2xl text-sm text-muted-foreground">{t("overridesHint")}</p>
        <ul className="grid max-w-3xl gap-2">
          {comms.rules.map((r) => (
            <li key={r.ruleId} className="flex flex-wrap items-center justify-between gap-3 border-b py-2 text-sm">
              <span>
                {r.name} <span className="text-muted-foreground">· {enums(`notificationType.${r.type}`)}</span>
              </span>
              <RuleOverrideSelect customerId={customer.id} ruleId={r.ruleId} label={r.name} ruleEnabled={r.ruleEnabled} value={r.override} disabled={!canConsent} />
            </li>
          ))}
        </ul>
      </div>
      <div className="grid gap-3">
        <SectionTitle>{t("history")}</SectionTitle>
        <DeliveriesTable items={deliveries.items} timeZone={tz} canRetry={can(me, "notifications.retry")} showCustomer={false} empty={t("empty")} />
      </div>
    </div>
  );
}
