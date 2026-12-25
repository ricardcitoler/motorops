import { BackLink } from "@/components/back-link";
import { PageTitle } from "@/components/page-title";
import { Suspense } from "react";
import { getTranslations } from "next-intl/server";
import Link from "next/link";
import { notFound } from "next/navigation";
import { can, PAYMENT_METHODS, type DeliveryNoteSummaryDto, type Page, type SupplierInvoiceDto } from "@motorops/shared";
import { ActionButton } from "@/components/actions";
import { CreateForm } from "@/components/create-form";
import { DataTable } from "@/components/data-table";
import { DeliveryNotesTable } from "@/components/delivery-notes-table";
import { SupplierInvoiceActions } from "@/components/entity-actions";
import { Forbidden } from "@/components/list-page";
import { SupplierInvoiceStatus } from "@/components/purchasing";
import { RowMenu } from "@/components/row-menu";
import { SectionHead, SectionTitle } from "@/components/section";
import { TableCell, TableRow } from "@/components/ui/table";
import { pageTitle } from "@/i18n/metadata";
import { ApiError, apiGet, getMe } from "@/lib/api.server";
import { supplierInvoiceLineFields } from "@/lib/entity-fields";
import { eur, formatDate, formatDay, formatQty } from "@/lib/format";

export const generateMetadata = pageTitle("supplierInvoice");

export default async function SupplierInvoicePage({ params }: PageProps<"/compras/facturas/[id]">) {
  const t = await getTranslations("supplierInvoices");
  return (
    <section className="grid gap-8">
      <BackLink href="/compras/facturas">{t("title")}</BackLink>
      <Suspense fallback={<p className="text-muted-foreground">{t("loadingOne")}</p>}>
        <SupplierInvoice params={params} />
      </Suspense>
    </section>
  );
}

async function SupplierInvoice({ params }: Pick<PageProps<"/compras/facturas/[id]">, "params">) {
  const { id } = await params;
  const me = await getMe();
  const [t, method] = await Promise.all([getTranslations("supplierInvoices"), getTranslations("enums.paymentMethod")]);
  if (!can(me, "purchases.view")) return <Forbidden what="purchases" />;
  let inv: SupplierInvoiceDto;
  try {
    inv = await apiGet<SupplierInvoiceDto>(`/supplier-invoices/${encodeURIComponent(id)}`);
  } catch (error) {
    if (error instanceof ApiError && (error.status === 404 || error.status === 400)) notFound();
    throw error;
  }
  const timeZone = me.organization.timezone;
  const manage = can(me, "payables.manage");
  const editing = manage && inv.status === "DRAFT";
  const base = `/supplier-invoices/${inv.id}`;
  const notes = editing ? await apiGet<Page<DeliveryNoteSummaryDto>>(`/delivery-notes?${new URLSearchParams({ supplierId: inv.supplierId, uninvoiced: "true", pageSize: "100" })}`) : null;

  return (
    <>
      <div className="grid gap-1">
        <div className="flex flex-wrap items-center gap-3">
          <PageTitle className="font-mono">{inv.number}</PageTitle>
          <SupplierInvoiceStatus invoice={inv} />
        </div>
        <p className="text-muted-foreground">
          <Link href={`/proveedores/${inv.supplierId}`} className="underline-offset-4 hover:underline">
            {inv.supplierName}
          </Link>
          {` · ${t("meta", { date: formatDay(inv.issueDate), due: formatDay(inv.dueDate) })} · ${t("createdBy", { name: inv.createdByName })}`}
        </p>
        {inv.notes && <p className="max-w-2xl whitespace-pre-line">{inv.notes}</p>}
      </div>

      {manage && (editing || Number(inv.paid) === 0) && (
        <div className="flex flex-wrap items-start gap-3">
          {editing && Number(inv.total) > 0 && (
            <ActionButton
              method="POST"
              path={`${base}/post`}
              label={t("post")}
              icon="checkin"
              variant="default"
              confirmText={t("postConfirm", { number: inv.number, total: eur.format(Number(inv.total)) })}
              successText={t("posted")}
            />
          )}
          <SupplierInvoiceActions item={inv} detail />
        </div>
      )}

      <div className="grid gap-3">
        <SectionHead title={t("lines")}>
          {editing && (
            <CreateForm
              endpoint={`${base}/lines`}
              schema="supplierInvoiceLine"
              title={t("addLine")}
              openLabel={t("addLine")}
              openVariant="outline"
              successText={t("lineAdded")}
              fields={supplierInvoiceLineFields(t)}
            />
          )}
        </SectionHead>
        <DataTable
          rows={inv.lines}
          rowKey={(l) => l.id}
          empty={t("noLines")}
          columns={[
            {
              header: t("concept"),
              className: "whitespace-normal",
              cell: (l) => (
                <>
                  {l.concept}
                  {l.deliveryNote && (
                    <span className="block text-xs text-muted-foreground">
                      <Link href={`/compras/albaranes/${l.deliveryNote.id}`} className="underline-offset-4 hover:underline">
                        {t("note", { code: l.deliveryNote.code })}
                      </Link>
                      {l.deliveryNote.total !== l.base && <span className="text-signal"> · {t("noteDiffers", { total: eur.format(Number(l.deliveryNote.total)) })}</span>}
                    </span>
                  )}
                </>
              ),
            },
            { header: t("baseShort"), kind: "number", cell: (l) => eur.format(Number(l.base)) },
            { header: t("vat"), kind: "number", cell: (l) => `${formatQty(l.taxRate)} %` },
            { header: t("taxShort"), kind: "number", cell: (l) => eur.format(Number(l.tax)) },
            {
              header: "",
              kind: "actions",
              show: editing,
              cell: (l) => (
                <RowMenu label={l.concept}>
                  <CreateForm
                    method="PATCH"
                    endpoint={`${base}/lines/${l.id}`}
                    schema="supplierInvoiceLine"
                    title={t("editLine")}
                    openLabel={t("editShort")}
                    openVariant="outline"
                    successText={t("lineUpdated")}
                    fields={supplierInvoiceLineFields(t, l)}
                  />
                  <ActionButton method="DELETE" path={`${base}/lines/${l.id}`} label={t("remove")} danger confirmText={t("removeConfirm", { concept: l.concept })} />
                </RowMenu>
              ),
            },
          ]}
          footer={
            <TableRow>
              <TableCell className="font-medium">{t("total")}</TableCell>
              <TableCell className="text-right tabular-nums">{eur.format(Number(inv.subtotal))}</TableCell>
              <TableCell />
              <TableCell className="text-right tabular-nums">
                {eur.format(Number(inv.taxTotal))}
                <span className="block text-base font-semibold">{eur.format(Number(inv.total))}</span>
              </TableCell>
              {editing && <TableCell />}
            </TableRow>
          }
        />
      </div>

      {notes && (
        <div className="grid gap-3">
          <SectionTitle count={notes.total}>{t("notesToAdd", { supplier: inv.supplierName })}</SectionTitle>
          <DeliveryNotesTable
            notes={notes.items}
            empty={t("noNotesToAdd")}
            showSupplier={false}
            showInvoice={false}
            actions={(n) => <ActionButton method="POST" path={`${base}/delivery-notes`} body={{ deliveryNoteId: n.id }} label={t("addNote")} icon="plus" successText={t("noteAdded")} />}
          />
        </div>
      )}

      {inv.status === "POSTED" && (
        <div className="grid gap-3">
          <SectionTitle>{t("payments")}</SectionTitle>
          <p className="text-sm">
            {t.rich("paidOf", {
              paid: eur.format(Number(inv.paid)),
              total: eur.format(Number(inv.total)),
              balance: eur.format(Number(inv.balance)),
              strong: (chunks) => <span className="font-medium">{chunks}</span>,
            })}
          </p>
          {inv.payments.length > 0 && (
            <ul className="grid gap-1 text-sm">
              {inv.payments.map((p) => (
                <li key={p.id} className="tabular-nums">
                  {formatDate(p.paidAt, timeZone)} · {eur.format(Number(p.amount))} · {method(p.method)}
                  <span className="text-muted-foreground">{[" ", p.createdByName, p.note].filter(Boolean).join(" · ")}</span>
                </li>
              ))}
            </ul>
          )}
          {manage && Number(inv.balance) > 0 && (
            <CreateForm
              endpoint={`${base}/payments`}
              schema="createSupplierPayment"
              timeZone={timeZone}
              idempotent
              title={t("recordPayment")}
              openLabel={t("recordPayment")}
              successText={t("paymentRecorded")}
              fields={[
                { name: "amount", label: t("paymentAmount"), hint: t("paymentHint"), required: true, inputMode: "decimal", defaultValue: inv.balance },
                { name: "method", label: t("paymentMethod"), type: "select", defaultValue: "TRANSFER", options: PAYMENT_METHODS.map((m) => ({ value: m, label: method(m) })) },
                { name: "paidAt", label: t("paidAt"), hint: t("paidAtHint"), type: "datetime-local" },
                { name: "note", label: t("paymentNote") },
              ]}
            />
          )}
        </div>
      )}
    </>
  );
}
