import { BackLink } from "@/components/back-link";
import { PageTitle } from "@/components/page-title";
import { Suspense } from "react";
import { PurchaseOrderActions } from "@/components/entity-actions";
import { getTranslations } from "next-intl/server";
import Link from "next/link";
import { notFound } from "next/navigation";
import { can, dateInZone, type DeliveryNoteSummaryDto, type Page, type PurchaseOrderDto, type SupplierDto } from "@motorops/shared";
import { ActionButton } from "@/components/actions";
import { CreateForm } from "@/components/create-form";
import { Forbidden } from "@/components/list-page";
import { PurchaseStatus, ReceiveForm } from "@/components/purchasing";
import { ApiError, apiGet, getMe } from "@/lib/api.server";
import { eur, eurCost, formatDate, formatDateTime, formatQty } from "@/lib/format";
import { DeliveryStatusBadge } from "@/components/deliveries";
import { buttonVariants } from "@/components/ui/button";
import { DataTable } from "@/components/data-table";
import { DeliveryNotesTable } from "@/components/delivery-notes-table";
import { SectionTitle } from "@/components/section";
import { pageTitle } from "@/i18n/metadata";

export const generateMetadata = pageTitle("purchaseOrder");

export default async function PurchaseOrderPage({ params }: PageProps<"/compras/[id]">) {
  const t = await getTranslations("purchases");
  return (
    <section className="grid gap-8">
      <BackLink href="/compras">{t("title")}</BackLink>
      <Suspense fallback={<p className="text-muted-foreground">{t("loadingOne")}</p>}>
        <PurchaseOrder params={params} />
      </Suspense>
    </section>
  );
}

async function PurchaseOrder({ params }: Pick<PageProps<"/compras/[id]">, "params">) {
  const { id } = await params;
  const me = await getMe();
  const t = await getTranslations("purchases");
  if (!can(me, "purchases.view")) return <Forbidden what="purchases" />;
  let order: PurchaseOrderDto;
  let notes: Page<DeliveryNoteSummaryDto>;
  let supplier: SupplierDto;
  try {
    [order, notes] = await Promise.all([
      apiGet<PurchaseOrderDto>(`/purchase-orders/${encodeURIComponent(id)}`),
      apiGet<Page<DeliveryNoteSummaryDto>>(`/delivery-notes?${new URLSearchParams({ purchaseOrderId: id, pageSize: "100" })}`),
    ]);
    supplier = await apiGet<SupplierDto>(`/suppliers/${order.supplierId}`);
  } catch (error) {
    if (error instanceof ApiError && (error.status === 404 || error.status === 400)) notFound();
    throw error;
  }
  const timeZone = me.organization.timezone;
  const manage = can(me, "purchases.manage");
  const draft = manage && order.status === "DRAFT";
  const receiving = manage && (order.status === "SENT" || order.status === "PARTIAL");
  const base = `/purchase-orders/${order.id}`;
  const [lastEmail] = order.emails;
  const emailForm = (
    <CreateForm
      endpoint={`${base}/email`} schema="emailPurchaseOrder"
      title={t("emailTitle", { code: order.code })}
      openLabel={draft ? t("email") : t("emailAgain")}
      openVariant={draft ? "default" : "outline"}
      submitLabel={t("emailSubmit")}
      icon={false}
      idempotent
      successText={t("emailQueued")}
      fields={[
        { name: "to", label: t("emailTo"), type: "email", required: true, wide: true, defaultValue: lastEmail?.to ?? supplier.email ?? "", hint: draft ? t("emailToHint") : undefined },
        {
          name: "message",
          label: t("emailMessage"),
          type: "textarea",
          required: true,
          wide: true,
          hint: t("emailMessageHint"),
          defaultValue: t("emailBody", { contact: supplier.contactName ?? "", hasContact: supplier.contactName ? "yes" : "no", code: order.code, workshop: me.organization.name }),
        },
      ]}
    />
  );

  return (
    <>
      <div className="grid gap-2">
        <div className="flex flex-wrap items-center gap-3">
          <PageTitle className="font-mono">{order.code}</PageTitle>
          <PurchaseStatus status={order.status} />
        </div>
        <p className="text-muted-foreground">
          {order.supplierName} · {t("createdBy", { name: order.createdByName, date: formatDateTime(order.createdAt, timeZone) })}
          {order.sentAt && ` · ${t("sentOn", { date: formatDate(order.sentAt, timeZone) })}`}
        </p>
        {lastEmail && (
          <p className="flex flex-wrap items-center gap-2 text-sm">
            {t("emailedTo", { to: lastEmail.to ?? "", date: formatDateTime(lastEmail.at, timeZone) })}
            <DeliveryStatusBadge d={lastEmail} />
          </p>
        )}
      </div>

      <dl className="grid max-w-3xl grid-cols-2 gap-4 rounded-xl bg-card p-5 ring-1 ring-border sm:grid-cols-3">
        <div>
          <dt className="text-sm text-muted-foreground">{t("amountNet")}</dt>
          <dd className="text-lg font-medium tabular-nums">{eur.format(Number(order.total))}</dd>
        </div>
        <div>
          <dt className="text-sm text-muted-foreground">{t("expectedAt")}</dt>
          <dd className="text-lg font-medium tabular-nums">{order.expectedAt ? formatDate(order.expectedAt, timeZone) : "—"}</dd>
        </div>
        <div>
          <dt className="text-sm text-muted-foreground">{t("lines")}</dt>
          <dd className="text-lg font-medium tabular-nums">{order.lineCount}</dd>
        </div>
        {order.notes && (
          <div className="col-span-full">
            <dt className="text-sm text-muted-foreground">{t("notes")}</dt>
            <dd className="whitespace-pre-line">{order.notes}</dd>
          </div>
        )}
      </dl>

      {order.lineCount > 0 && (
        <div className="flex flex-wrap items-start gap-3">
          {(draft || receiving) && emailForm}
          {draft && <ActionButton method="POST" path={`${base}/send`} label={t("markSent")} confirmText={t("markSentConfirm", { code: order.code })} />}
          <a href={`/api/v1${base}/pdf`} target="_blank" rel="noreferrer" className={buttonVariants({ variant: "outline" })}>
            {t("viewPdf")}
          </a>
        </div>
      )}

      {manage && (draft || order.status === "SENT") && (
        <div className="flex flex-wrap items-start gap-3">
          {draft && (
            <>
              <ActionButton method="POST" path={`${base}/low-stock`} label={t("addLowStock")} icon="plus" />
              <CreateForm
                endpoint={`${base}/lines`} schema="purchaseOrderLine"
                title={t("addLine")}
                openLabel={t("addLine")}
                openVariant="outline"
                successText={t("lineAdded")}
                fields={[
                  { name: "productId", label: t("part"), type: "picker", picker: "product" as const, required: true },
                  { name: "quantity", label: t("quantity"), required: true, inputMode: "decimal" },
                  { name: "unitCost", label: t("unitCost"), required: true, inputMode: "decimal" },
                  { name: "workOrderId", label: t("forWorkOrder"), hint: t("forWorkOrderHint"), type: "picker", picker: "workOrder" as const },
                ]}
              />
            </>
          )}
          <PurchaseOrderActions item={order} timeZone={timeZone} />
        </div>
      )}

      {/* The key remounts the form after each delivery: new pending quantities and another idempotency key. */}
      {receiving && <ReceiveForm key={order.lines.map((l) => l.received).join()} orderId={order.id} lines={order.lines} today={dateInZone(new Date(), timeZone)} />}

      <div className="grid gap-3">
        <SectionTitle>{t("lines")}</SectionTitle>
        <DataTable
          rows={order.lines}
          rowKey={(l) => l.id}
          empty={t("noLines")}
          columns={[
            {
              header: t("sku"),
              cell: (l) => (
                <Link href={`/inventario/${l.productId}`} className="font-mono underline-offset-4 hover:underline">
                  {l.sku}
                </Link>
              ),
            },
            { header: t("part"), className: "whitespace-normal", cell: (l) => l.name },
            {
              header: t("forWorkOrder"),
              show: order.lines.some((l) => l.workOrderId),
              cell: (l) =>
                l.workOrderId && (
                  <Link href={`/ordenes/${l.workOrderId}`} className="font-mono underline-offset-4 hover:underline">
                    {l.workOrderCode}
                  </Link>
                ),
            },
            { header: t("ordered"), kind: "number", cell: (l) => formatQty(l.quantity, l.unit) },
            {
              header: t("received"),
              kind: "number",
              className: (l) => (Number(l.received) >= Number(l.quantity) ? "text-positive" : Number(l.received) > 0 ? "text-signal" : "text-muted-foreground"),
              cell: (l) => formatQty(l.received),
            },
            { header: t("cost"), kind: "number", cell: (l) => eurCost.format(Number(l.unitCost)) },
            { header: t("amount"), kind: "number", cell: (l) => eur.format(Number(l.quantity) * Number(l.unitCost)) },
            {
              header: t("remove"),
              kind: "actions",
              show: draft,
              cell: (l) => <ActionButton method="DELETE" path={`${base}/lines/${l.id}`} label={t("remove")} danger confirmText={t("removeConfirm", { sku: l.sku })} />,
            },
          ]}
        />
      </div>

      {order.status !== "DRAFT" && order.status !== "CANCELLED" && (
        <div className="grid gap-3">
          <SectionTitle>{t("notesTitle")}</SectionTitle>
          <DeliveryNotesTable notes={notes.items} empty={t("noNotes")} showSupplier={false} />
        </div>
      )}
    </>
  );
}
