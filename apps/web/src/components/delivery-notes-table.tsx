import Link from "next/link";
import { useTranslations } from "next-intl";
import type { DeliveryNoteSummaryDto } from "@motorops/shared";
import { DataTable, type Column } from "@/components/data-table";
import { DotBadge } from "@/components/dot-badge";
import { eur, formatDay } from "@/lib/format";

/** Delivery notes: the list, those of an order and those of a supplier yet to be invoiced (`actions` changes in each place). */
export function DeliveryNotesTable({
  notes,
  empty,
  sortable,
  showSupplier = true,
  showInvoice = true,
  actions,
}: {
  notes: DeliveryNoteSummaryDto[];
  empty: string;
  /** Only the list reads the order from the URL. */
  sortable?: boolean;
  showSupplier?: boolean;
  showInvoice?: boolean;
  actions?: Column<DeliveryNoteSummaryDto>["cell"];
}) {
  const t = useTranslations("deliveryNotes");
  const sort = (field: string) => (sortable ? field : undefined);
  return (
    <DataTable
      rows={notes}
      rowKey={(n) => n.id}
      empty={empty}
      columns={[
        {
          header: t("code"),
          sort: sort("code"),
          cell: (n) => (
            <>
              <Link href={`/compras/albaranes/${n.id}`} className="font-mono underline-offset-4 hover:underline">
                {n.code}
              </Link>
              {n.returnOf && <span className="text-muted-foreground"> · {t("returnShort")}</span>}
            </>
          ),
        },
        { header: t("reference"), className: "font-mono", cell: (n) => n.reference },
        { header: t("supplier"), sort: sort("supplier"), show: showSupplier, cell: (n) => n.supplierName },
        { header: t("receivedOn"), sort: sort("date"), className: "tabular-nums", cell: (n) => formatDay(n.receivedOn) },
        { header: t("lines"), kind: "number", cell: (n) => n.lineCount },
        { header: t("amount"), kind: "number", cell: (n) => eur.format(Number(n.total)) },
        {
          header: t("invoice"),
          show: showInvoice,
          cell: (n) =>
            n.invoice ? (
              <Link href={`/compras/facturas/${n.invoice.id}`} className="font-mono underline-offset-4 hover:underline">
                {n.invoice.number}
              </Link>
            ) : (
              <DotBadge tone="wait">{t(n.returnOf ? "uncredited" : "uninvoiced")}</DotBadge>
            ),
        },
        { header: "", kind: "actions", show: !!actions, cell: (n) => actions?.(n) },
      ]}
    />
  );
}
