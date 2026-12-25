import Link from "next/link";
import { useTranslations } from "next-intl";
import type { InvoiceSummaryDto } from "@motorops/shared";
import { ActionButton } from "@/components/actions";
import { PaymentBadge } from "@/components/billing";
import { DataTable } from "@/components/data-table";
import { RowMenu } from "@/components/row-menu";
import { eur, formatDate } from "@/lib/format";

/** Invoices of the list and of the customer's page (`showCustomer` = false: without its column and without sorting, which is not in the URL there). */
export function InvoicesTable({
  items,
  timeZone,
  manage,
  empty,
  showCustomer = true,
}: {
  items: InvoiceSummaryDto[];
  timeZone: string;
  manage: boolean;
  empty: string;
  showCustomer?: boolean;
}) {
  const sort = (field: string) => (showCustomer ? field : undefined);
  const t = useTranslations("invoices");
  return (
    <DataTable
      rows={items}
      rowKey={(i) => i.id}
      empty={empty}
      columns={[
        {
          header: t("number"),
          sort: sort("code"),
          cell: (i) => (
            <>
              <Link href={`/facturas/${i.id}`} className="font-mono underline-offset-4 hover:underline">
                {i.code}
              </Link>
              {i.rectifiesId && <span className="text-muted-foreground"> · {t("corrective")}</span>}
            </>
          ),
        },
        { header: t("date"), sort: sort("date"), className: "tabular-nums", cell: (i) => i.issuedAt && formatDate(i.issuedAt, timeZone) },
        { header: t("customer"), show: showCustomer, sort: sort("customer"), className: "font-medium", cell: (i) => i.customerName },
        { header: t("workOrder"), className: "font-mono", cell: (i) => i.workOrderCode ?? i.installment?.contractCode ?? i.intervention?.code },
        { header: t("total"), kind: "number", sort: sort("total"), cell: (i) => eur.format(Number(i.total)) },
        { header: t("pending"), kind: "number", cell: (i) => i.paymentStatus && eur.format(Number(i.balance)) },
        { header: t("payment"), cell: (i) => <PaymentBadge status={i.paymentStatus} /> },
        {
          header: "",
          kind: "actions",
          cell: (i) =>
            i.status !== "DRAFT" ? (
              <RowMenu label={i.code}>
                <Link href={`/facturas/${i.id}`}>{t("open")}</Link>
                <a href={`/api/v1/invoices/${i.id}/pdf`} target="_blank" rel="noreferrer">
                  {t("viewPdf")}
                </a>
              </RowMenu>
            ) : manage ? (
              <RowMenu label={`${i.code} · ${i.customerName}`}>
                <Link href={`/facturas/${i.id}`}>{t("editDraft")}</Link>
                <ActionButton method="DELETE" path={`/invoices/${i.id}`} label={t("deleteDraft")} danger confirmText={t("deleteDraftConfirm")} />
              </RowMenu>
            ) : (
              " "
            ),
        },
      ]}
    />
  );
}
