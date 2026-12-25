import { BackLink } from "@/components/back-link";
import { PageTitle } from "@/components/page-title";
import { Suspense } from "react";
import { SupplierActions } from "@/components/entity-actions";
import { getTranslations } from "next-intl/server";
import Link from "next/link";
import { notFound } from "next/navigation";
import { can, type Page, type PurchaseOrderSummaryDto, type SupplierDto, type SupplierInvoiceSummaryDto } from "@motorops/shared";
import { Forbidden } from "@/components/list-page";
import { PurchaseStatus } from "@/components/purchasing";
import { ApiError, apiGet, getMe } from "@/lib/api.server";
import { eur, formatDate } from "@/lib/format";
import { DataTable } from "@/components/data-table";
import { SectionTitle } from "@/components/section";
import { SupplierInvoicesTable } from "@/components/supplier-invoices-table";
import { pageTitle } from "@/i18n/metadata";

export const generateMetadata = pageTitle("supplier");

export default async function SupplierPage({ params }: PageProps<"/proveedores/[id]">) {
  const t = await getTranslations("suppliers");
  return (
    <section className="grid gap-8">
      <BackLink href="/proveedores">{t("title")}</BackLink>
      <Suspense fallback={<p className="text-muted-foreground">{t("loadingOne")}</p>}>
        <Supplier params={params} />
      </Suspense>
    </section>
  );
}

async function Supplier({ params }: Pick<PageProps<"/proveedores/[id]">, "params">) {
  const { id } = await params;
  const me = await getMe();
  const t = await getTranslations("suppliers");
  if (!can(me, "purchases.view")) return <Forbidden what="suppliers" />;
  let supplier: SupplierDto;
  let orders: Page<PurchaseOrderSummaryDto>;
  let invoices: Page<SupplierInvoiceSummaryDto>;
  try {
    [supplier, orders, invoices] = await Promise.all([
      apiGet<SupplierDto>(`/suppliers/${encodeURIComponent(id)}`),
      apiGet<Page<PurchaseOrderSummaryDto>>(`/purchase-orders?${new URLSearchParams({ supplierId: id, pageSize: "50" })}`),
      apiGet<Page<SupplierInvoiceSummaryDto>>(`/supplier-invoices?${new URLSearchParams({ supplierId: id, pageSize: "50" })}`),
    ]);
  } catch (error) {
    if (error instanceof ApiError && (error.status === 404 || error.status === 400)) notFound();
    throw error;
  }
  const timeZone = me.organization.timezone;
  const manage = can(me, "purchases.manage");

  return (
    <>
      <div className="grid gap-1">
        <PageTitle>{supplier.name}</PageTitle>
        <p className="text-muted-foreground">
          {[supplier.taxId, supplier.contactName, supplier.phone, supplier.email, supplier.leadTimeDays !== null && t("deliveryIn", { n: supplier.leadTimeDays }), supplier.paymentTermsDays !== null && t("paymentIn", { n: supplier.paymentTermsDays }), !supplier.active && t("inactiveCap")]
            .filter(Boolean)
            .join(" · ") || t("noContact")}
        </p>
        {supplier.notes && <p className="max-w-2xl whitespace-pre-line">{supplier.notes}</p>}
      </div>
      {manage && (
        <div className="flex flex-wrap items-start gap-3">
          <SupplierActions item={supplier} detail />
        </div>
      )}
      <div className="grid gap-3">
        <SectionTitle>{t("orders")}</SectionTitle>
        <DataTable
          rows={orders.items}
          rowKey={(o) => o.id}
          empty={t("noOrders")}
          columns={[
            {
              header: t("order"),
              cell: (o) => (
                <Link href={`/compras/${o.id}`} className="font-mono underline-offset-4 hover:underline">
                  {o.code}
                </Link>
              ),
            },
            { header: t("status"), cell: (o) => <PurchaseStatus status={o.status} /> },
            { header: t("amount"), kind: "number", cell: (o) => eur.format(Number(o.total)) },
            { header: t("createdAt"), className: "text-muted-foreground tabular-nums", cell: (o) => formatDate(o.createdAt, timeZone) },
          ]}
        />
      </div>
      <div className="grid gap-3">
        <SectionTitle>{t("invoices")}</SectionTitle>
        <SupplierInvoicesTable invoices={invoices.items} manage={can(me, "payables.manage")} empty={t("noInvoices")} />
      </div>
    </>
  );
}
