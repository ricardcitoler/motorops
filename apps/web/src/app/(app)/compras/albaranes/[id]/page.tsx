import { BackLink } from "@/components/back-link";
import { PageTitle } from "@/components/page-title";
import { Suspense } from "react";
import { getTranslations } from "next-intl/server";
import Link from "next/link";
import { notFound } from "next/navigation";
import { can, dateInZone, type DeliveryNoteDto } from "@motorops/shared";
import { DataTable } from "@/components/data-table";
import { DotBadge } from "@/components/dot-badge";
import { DeliveryNoteActions } from "@/components/entity-actions";
import { Forbidden } from "@/components/list-page";
import { Fact, Facts, SectionTitle } from "@/components/section";
import { SupplierReturnForm } from "@/components/supplier-return-form";
import { buttonVariants } from "@/components/ui/button";
import { pageTitle } from "@/i18n/metadata";
import { ApiError, apiGet, getMe } from "@/lib/api.server";
import { eur, eurCost, formatDateTime, formatDay, formatQty } from "@/lib/format";

export const generateMetadata = pageTitle("deliveryNote");

export default async function DeliveryNotePage({ params }: PageProps<"/compras/albaranes/[id]">) {
  const t = await getTranslations("deliveryNotes");
  return (
    <section className="grid gap-8">
      <BackLink href="/compras/albaranes">{t("title")}</BackLink>
      <Suspense fallback={<p className="text-muted-foreground">{t("loadingOne")}</p>}>
        <DeliveryNote params={params} />
      </Suspense>
    </section>
  );
}

async function DeliveryNote({ params }: Pick<PageProps<"/compras/albaranes/[id]">, "params">) {
  const { id } = await params;
  const me = await getMe();
  const t = await getTranslations("deliveryNotes");
  if (!can(me, "purchases.view")) return <Forbidden what="purchases" />;
  let note: DeliveryNoteDto;
  try {
    note = await apiGet<DeliveryNoteDto>(`/delivery-notes/${encodeURIComponent(id)}`);
  } catch (error) {
    if (error instanceof ApiError && (error.status === 404 || error.status === 400)) notFound();
    throw error;
  }
  const manage = can(me, "purchases.manage");
  const returnable = note.lines.filter((l) => Number(l.returnable) > 0);

  return (
    <>
      <div className="grid gap-1">
        <PageTitle className="font-mono">{note.code}</PageTitle>
        <p className="text-muted-foreground first-letter:uppercase">
          {note.returnOf && `${t("returnShort")} · `}
          <Link href={`/proveedores/${note.supplierId}`} className="underline-offset-4 hover:underline">
            {note.supplierName}
          </Link>
          {" · "}
          {t("createdBy", { name: note.createdByName, date: formatDateTime(note.createdAt, me.organization.timezone) })}
        </p>
      </div>
      <Facts>
        <Fact label={t(note.returnOf ? "returnReference" : "reference")}>{note.reference}</Fact>
        <Fact label={t(note.returnOf ? "returnedOn" : "receivedOn")}>{formatDay(note.receivedOn)}</Fact>
        <Fact label={t("amount")}>{eur.format(Number(note.total))}</Fact>
        <Fact label={t("invoice")}>
          {note.invoice ? (
            <Link href={`/compras/facturas/${note.invoice.id}`} className="font-mono underline-offset-4 hover:underline">
              {note.invoice.number}
            </Link>
          ) : (
            <DotBadge tone="wait">{t(note.returnOf ? "uncredited" : "uninvoiced")}</DotBadge>
          )}
        </Fact>
        {note.returnOf && (
          <Fact label={t("returnOf")}>
            <Link href={`/compras/albaranes/${note.returnOf.id}`} className="font-mono underline-offset-4 hover:underline">
              {note.returnOf.code}
            </Link>
          </Fact>
        )}
        {note.returns.length > 0 && (
          <Fact label={t("returns")}>
            <span className="flex flex-wrap gap-x-3">
              {note.returns.map((r) => (
                <Link key={r.id} href={`/compras/albaranes/${r.id}`} className="font-mono underline-offset-4 hover:underline">
                  {r.code}
                </Link>
              ))}
            </span>
          </Fact>
        )}
        {note.notes && (
          <Fact label={t(note.returnOf ? "returnReason" : "notes")} className="col-span-full whitespace-pre-line">
            {note.notes}
          </Fact>
        )}
      </Facts>
      <div className="flex flex-wrap gap-3">
        {note.returnOf && (
          <a href={`/api/v1/delivery-notes/${note.id}/pdf`} target="_blank" rel="noreferrer" className={buttonVariants({ variant: "outline" })}>
            {t("returnPdf")}
          </a>
        )}
        {manage && returnable.length > 0 && <SupplierReturnForm id={note.id} lines={returnable} today={dateInZone(new Date(), me.organization.timezone)} />}
        {manage && <DeliveryNoteActions item={note} />}
      </div>
      <div className="grid gap-3">
        <SectionTitle>{t("lines")}</SectionTitle>
        <DataTable
          rows={note.lines}
          rowKey={(l) => l.id}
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
              header: t("order"),
              cell: (l) =>
                l.purchaseOrder && (
                  <Link href={`/compras/${l.purchaseOrder.id}`} className="font-mono underline-offset-4 hover:underline">
                    {l.purchaseOrder.code}
                  </Link>
                ),
            },
            { header: t("quantity"), kind: "number", cell: (l) => formatQty(l.quantity, l.unit) },
            { header: t("cost"), kind: "number", cell: (l) => eurCost.format(Number(l.unitCost)) },
            { header: t("amount"), kind: "number", cell: (l) => eur.format(Number(l.quantity) * Number(l.unitCost)) },
          ]}
        />
        {manage && <p className="text-xs text-muted-foreground">{t(note.returnOf ? "returnCreditHint" : "correctHint")}</p>}
      </div>
    </>
  );
}
