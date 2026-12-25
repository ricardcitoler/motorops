import Link from "next/link";
import { useTranslations } from "next-intl";
import type { SupplierInvoiceSummaryDto } from "@motorops/shared";
import { DataTable } from "@/components/data-table";
import { SupplierInvoiceActions } from "@/components/entity-actions";
import { SupplierInvoiceStatus } from "@/components/purchasing";
import { RowMenu } from "@/components/row-menu";
import { eur, formatDay } from "@/lib/format";

/** Supplier invoices: the list (`sortable`, with supplier) and the supplier's page. */
export function SupplierInvoicesTable({ invoices, empty, manage, sortable }: { invoices: SupplierInvoiceSummaryDto[]; empty: string; manage: boolean; sortable?: boolean }) {
  const t = useTranslations("supplierInvoices");
  const sort = (field: string) => (sortable ? field : undefined);
  return (
    <DataTable
      rows={invoices}
      rowKey={(i) => i.id}
      empty={empty}
      columns={[
        {
          header: t("number"),
          sort: sort("number"),
          cell: (i) => (
            <Link href={`/compras/facturas/${i.id}`} className="font-mono underline-offset-4 hover:underline">
              {i.number}
            </Link>
          ),
        },
        { header: t("supplier"), sort: sort("supplier"), show: !!sortable, className: "font-medium", cell: (i) => i.supplierName },
        { header: t("issueDate"), sort: sort("date"), className: "tabular-nums", cell: (i) => formatDay(i.issueDate) },
        { header: t("dueDate"), sort: sort("dueDate"), className: (i) => (i.overdue ? "tabular-nums text-destructive" : "tabular-nums"), cell: (i) => formatDay(i.dueDate) },
        { header: t("total"), sort: sort("total"), kind: "number", cell: (i) => eur.format(Number(i.total)) },
        { header: t("balance"), kind: "number", cell: (i) => i.paymentStatus && eur.format(Number(i.balance)) },
        { header: t("status"), cell: (i) => <SupplierInvoiceStatus invoice={i} /> },
        {
          header: "",
          kind: "actions",
          show: manage,
          cell: (i) =>
            i.status === "DRAFT" || Number(i.paid) === 0 ? (
              <RowMenu label={i.number}>
                <SupplierInvoiceActions item={i} />
              </RowMenu>
            ) : (
              " "
            ),
        },
      ]}
    />
  );
}
