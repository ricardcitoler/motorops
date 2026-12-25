import { useTranslations } from "next-intl";
import {
  LINE_KINDS,
  type DocumentLineDto,
  type DocumentTotalsDto,
  type InvoicePaymentStatus,
  type QuoteStatus,
} from "@motorops/shared";
import { ActionButton } from "@/components/actions";
import { RowMenu } from "@/components/row-menu";
import { CreateForm, type Field } from "@/components/create-form";
import { DotBadge } from "@/components/dot-badge";
import { TableCell, TableRow } from "@/components/ui/table";
import { numberFormat } from "@/lib/current-locale";
import { eur, formatQty } from "@/lib/format";
import { DataTable } from "@/components/data-table";

const percent = numberFormat({ style: "percent", maximumFractionDigits: 2 });
const pct = (v: string) => percent.format(Number(v) / 100);

/**
 * Lines and totals of a quote or invoice. editPath: API base to add and remove lines (draft only).
 * stock: on an invoice without a work order, what issuing it does with its warehouse parts (`sale` deducts them, `return` puts them back).
 */
export function DocumentLines({
  lines,
  totals,
  editPath,
  stock,
  canPickParts,
}: {
  lines: DocumentLineDto[];
  totals: DocumentTotalsDto;
  editPath?: string;
  stock?: "sale" | "return";
  canPickParts?: boolean;
}) {
  const t = useTranslations("documents");
  const kind = useTranslations("enums.lineKind");
  const lineFields = (l?: DocumentLineDto): Field[] => [
    { name: "kind", label: t("kind"), type: "select", defaultValue: l?.kind, hint: stock === "sale" && !l ? t("kindStockHint") : undefined, options: LINE_KINDS.map((k) => ({ value: k, label: kind(k) })) },
    { name: "description", label: t("concept"), required: true, defaultValue: l?.description },
    { name: "quantity", label: t("quantity"), required: true, inputMode: "decimal", defaultValue: l?.quantity ?? "1", hint: t("quantityHint") },
    { name: "unitPrice", label: t("unitPrice"), required: true, inputMode: "decimal", defaultValue: l?.unitPrice },
    { name: "discountPct", label: t("discount"), required: !!l, inputMode: "decimal", defaultValue: l?.discountPct ?? "0" },
    { name: "taxRate", label: t("taxRate"), required: !!l, inputMode: "decimal", hint: l ? undefined : t("taxRateHint"), defaultValue: l?.taxRate },
  ];
  return (
    <div className="grid gap-4">
      <DataTable
          rows={lines}
          rowKey={(l) => l.id}
          empty={t("empty")}
          columns={[
            {
              header: t("concept"),
              className: "whitespace-normal",
              cell: (l) => (
                <>
                  <span className="text-muted-foreground">{kind(l.kind)}:</span> {l.description}
                  {stock && l.fromStock && (
                    <span className="block text-xs text-muted-foreground">
                      {stock === "sale" ? t("leavesStock") : l.returnsToStock ? t("returnsToStock") : t("notReturned")}
                    </span>
                  )}
                </>
              ),
            },
            { header: t("quantity"), kind: "number", cell: (l) => formatQty(l.quantity) },
            { header: t("price"), kind: "number", cell: (l) => eur.format(Number(l.unitPrice)) },
            { header: t("discountShort"), kind: "number", cell: (l) => (Number(l.discountPct) ? pct(l.discountPct) : null) },
            { header: t("vat"), kind: "number", cell: (l) => pct(l.taxRate) },
            { header: t("amount"), kind: "number", cell: (l) => eur.format(Number(l.net)) },
            {
              header: "",
              kind: "actions",
              show: !!editPath,
              cell: (l) => (
                <RowMenu label={l.description}>
                  <CreateForm
                    method="PATCH"
                    endpoint={`${editPath}/lines/${l.id}`}
                    schema="createLine"
                    title={t("editLine")}
                    openLabel={t("edit")}
                    openVariant="outline"
                    successText={t("lineUpdated")}
                    fields={lineFields(l)}
                  />
                  {stock === "return" && l.fromStock && (
                    <ActionButton
                      method="PATCH"
                      path={`${editPath}/lines/${l.id}/stock`}
                      body={{ returnsToStock: !l.returnsToStock }}
                      label={l.returnsToStock ? t("doNotReturn") : t("doReturn")}
                      icon="release"
                    />
                  )}
                  <ActionButton method="DELETE" path={`${editPath}/lines/${l.id}`} label={t("remove")} danger confirmText={t("removeConfirm", { line: l.description })} />
                </RowMenu>
              ),
            },
          ]}
          footer={
            <>
              {totals.taxes.map((x) => (
                <TableRow key={x.rate}>
                  <TableCell colSpan={5} className="text-right text-muted-foreground">
                    {t("taxBase", { base: eur.format(Number(x.base)), rate: pct(x.rate) })}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{eur.format(Number(x.tax))}</TableCell>
                  {editPath && <TableCell />}
                </TableRow>
              ))}
              <TableRow>
                <TableCell colSpan={5} className="text-right font-medium">
                  {t("total", { base: eur.format(Number(totals.subtotal)), tax: eur.format(Number(totals.taxTotal)) })}
                </TableCell>
                <TableCell className="text-right text-base font-semibold tabular-nums">{eur.format(Number(totals.total))}</TableCell>
                {editPath && <TableCell />}
              </TableRow>
            </>
          }
        />
      {editPath && (
        <div className="flex flex-wrap items-start gap-3">
          {stock === "sale" && canPickParts && (
            <CreateForm
              endpoint={`${editPath}/parts`}
              schema="addInvoicePart"
              title={t("newPart")}
              openLabel={t("addPart")}
              successText={t("partAdded")}
              fields={[
                { name: "productId", label: t("product"), type: "picker", picker: "product", required: true, hint: t("productHint") },
                { name: "quantity", label: t("quantity"), required: true, inputMode: "decimal", defaultValue: "1" },
                { name: "discountPct", label: t("discount"), inputMode: "decimal", defaultValue: "0" },
              ]}
            />
          )}
          <CreateForm
            endpoint={`${editPath}/lines`} schema="createLine"
            title={t("newLine")}
            openLabel={t("addLine")}
            openVariant="outline"
            successText={t("lineAdded")}
            fields={lineFields()}
          />
        </div>
      )}
    </div>
  );
}

export function QuoteStatusBadge({ status }: { status: QuoteStatus }) {
  const tone = status === "ACCEPTED" ? "done" : status === "SENT" ? "wait" : status === "DRAFT" ? "idle" : "off";
  const t = useTranslations("enums.quoteStatus");
  return <DotBadge tone={tone}>{t(status)}</DotBadge>;
}

export function PaymentBadge({ status }: { status: InvoicePaymentStatus | null }) {
  const t = useTranslations("enums");
  if (!status) return <DotBadge tone="idle">{t("quoteStatus.DRAFT")}</DotBadge>;
  return <DotBadge tone={status === "PAID" ? "done" : status === "RECTIFIED" ? "off" : "wait"}>{t(`paymentStatus.${status}`)}</DotBadge>;
}
