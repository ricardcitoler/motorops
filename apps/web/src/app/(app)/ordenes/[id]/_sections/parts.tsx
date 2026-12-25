import { getTranslations } from "next-intl/server";
import Link from "next/link";
import { can, type MeResponse, type WorkOrderDto, type WorkOrderPartsDto } from "@motorops/shared";
import { ActionButton } from "@/components/actions";
import { CreateForm } from "@/components/create-form";
import { apiGet } from "@/lib/api.server";
import { eur, eurCost, formatDate, formatQty } from "@/lib/format";
import { DataTable } from "@/components/data-table";
import { PurchaseStatus } from "@/components/purchasing";
import { SectionHead, SectionTitle } from "@/components/section";

export async function Parts({ wo, me, closed }: { wo: WorkOrderDto; me: MeResponse; closed: boolean }) {
  const canParts = can(me, "workOrders.parts") && !closed;
  const [{ parts, ordered, materialCost }, tr, reservation] = await Promise.all([
    apiGet<WorkOrderPartsDto>(`/work-orders/${wo.id}/parts`),
    getTranslations("workOrder"),
    getTranslations("enums.reservationStatus"),
  ]);
  const mountable = wo.status === "APPROVED" || wo.status === "IN_PROGRESS";
  const returnable = mountable || wo.status === "ON_HOLD";
  return (
    <div className="grid gap-3">
      <SectionHead title={tr("parts")} count={parts.length}>
        <div className="flex flex-wrap gap-2">
        {can(me, "purchases.manage") && !closed && (
          <CreateForm
            endpoint={`/work-orders/${wo.id}/purchases`}
            schema="orderPart"
            title={tr("orderPartTitle")}
            openLabel={tr("orderPart")}
            openVariant="outline"
            successText={tr("partOrdered")}
            fields={[
              { name: "productId", label: tr("product"), type: "picker", picker: "product", required: true },
              { name: "quantity", label: tr("quantity"), required: true, inputMode: "decimal", defaultValue: "1" },
              { name: "supplierId", label: tr("supplier"), hint: tr("supplierHint"), type: "picker", picker: "supplier" },
              { name: "unitCost", label: tr("orderCost"), hint: tr("orderCostHint"), inputMode: "decimal" },
            ]}
          />
        )}
        {canParts && (
          <CreateForm
            endpoint={`/work-orders/${wo.id}/parts`} schema="reservePart"
            idempotent
            title={tr("reservePart")}
            openLabel={tr("addPart")}
            openVariant="outline"
            successText={tr("partReserved")}
            fields={[
              {
                name: "productId",
                label: tr("product"),
                type: "picker",
                picker: "product",
                required: true,
              },
              { name: "quantity", label: tr("quantity"), required: true, inputMode: "decimal", defaultValue: "1" },
            ]}
          />
        )}
        </div>
      </SectionHead>
      <DataTable
        rows={parts}
        rowKey={(p) => p.id}
        empty={tr("noParts")}
        columns={[
          {
            header: tr("part"),
            className: "whitespace-normal",
            cell: (p) => (
              <>
                <Link href={`/inventario/${p.productId}`} className="font-mono underline-offset-4 hover:underline">
                  {p.sku}
                </Link>{" "}
                {p.name}
              </>
            ),
          },
          {
            header: tr("status"),
            cell: (p) => {
              const returned = p.consumption ? Number(p.quantity) - Number(p.consumption.returnable) : 0;
              return (
                <>
                  {reservation(p.status)}
                  {returned > 0 && <span className="text-muted-foreground"> · {tr("returned", { qty: formatQty(String(returned)) })}</span>}
                </>
              );
            },
          },
          { header: tr("quantity"), kind: "number", cell: (p) => formatQty(p.quantity, p.unit) },
          { header: tr("unitPrice"), kind: "number", cell: (p) => eur.format(Number(p.sellPrice)) },
          { header: tr("unitCost"), kind: "number", show: materialCost !== null, cell: (p) => p.consumption?.unitCost && eurCost.format(Number(p.consumption.unitCost)) },
          {
            header: tr("actions"),
            kind: "actions",
            show: canParts,
            className: "whitespace-normal",
            cell: (p) => (
              <div className="flex flex-wrap items-start justify-end gap-2">
                {p.status === "ACTIVE" && mountable && <ActionButton method="POST" path={`/parts/${p.id}/consume`} idempotent label={tr("mount")} icon="mount" />}
                {p.status === "ACTIVE" && <ActionButton method="POST" path={`/parts/${p.id}/release`} idempotent label={tr("release")} icon="release" variant="ghost" />}
                {returnable && p.consumption && Number(p.consumption.returnable) > 0 && (
                  <CreateForm
                    endpoint={`/stock-movements/${p.consumption.id}/returns`}
                    schema="returnPart"
                    idempotent
                    title={tr("returnToStock")}
                    openLabel={tr("return")}
                    openVariant="outline"
                    successText={tr("returnedToStock")}
                    fields={[
                      { name: "quantity", label: tr("quantityUnit", { unit: p.unit }), required: true, inputMode: "decimal", defaultValue: p.consumption.returnable },
                      { name: "reason", label: tr("reason"), hint: tr("optional") },
                    ]}
                  />
                )}
              </div>
            ),
          },
        ]}
      />
      {ordered.length > 0 && (
        <>
          <SectionTitle as="h3">{tr("orderedParts")}</SectionTitle>
          <DataTable
            label={tr("orderedParts")}
            rows={ordered}
            rowKey={(l) => l.id}
            columns={[
              {
                header: tr("part"),
                className: "whitespace-normal",
                cell: (l) => (
                  <>
                    <span className="font-mono">{l.sku}</span> {l.name}
                  </>
                ),
              },
              {
                header: tr("order"),
                className: "font-mono",
                cell: (l) =>
                  can(me, "purchases.view") ? (
                    <Link href={`/compras/${l.purchaseOrderId}`} className="underline-offset-4 hover:underline">
                      {l.purchaseOrderCode}
                    </Link>
                  ) : (
                    l.purchaseOrderCode
                  ),
              },
              { header: tr("status"), cell: (l) => <PurchaseStatus status={l.purchaseOrderStatus} /> },
              { header: tr("quantity"), kind: "number", cell: (l) => formatQty(l.quantity, l.unit) },
              { header: tr("received"), kind: "number", cell: (l) => formatQty(l.received, l.unit) },
              { header: tr("expectedAt"), className: "tabular-nums", cell: (l) => l.expectedAt && formatDate(l.expectedAt, me.organization.timezone) },
            ]}
          />
        </>
      )}
      {materialCost !== null && (
        <p className="text-sm">
          {tr.rich("materialCost", {
            cost: eur.format(Number(materialCost)),
            strong: (chunks) => <span className="font-medium tabular-nums">{chunks}</span>,
            muted: (chunks) => <span className="text-muted-foreground">{chunks}</span>,
          })}
        </p>
      )}
    </div>
  );
}
