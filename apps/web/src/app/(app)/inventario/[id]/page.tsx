import { BackLink } from "@/components/back-link";
import { PageTitle } from "@/components/page-title";
import { Suspense } from "react";
import { ProductActions } from "@/components/entity-actions";
import { getTranslations } from "next-intl/server";
import Link from "next/link";
import { notFound } from "next/navigation";
import { can, type ProductDto, type StockMovementDto } from "@motorops/shared";
import { CreateForm } from "@/components/create-form";
import { Forbidden } from "@/components/list-page";
import { DotBadge } from "@/components/dot-badge";
import { ApiError, apiGet, getMe } from "@/lib/api.server";
import { eur, eurCost, formatDateTime, formatPercent, formatQty } from "@/lib/format";
import { DataTable } from "@/components/data-table";
import { SectionTitle } from "@/components/section";
import { pageTitle } from "@/i18n/metadata";

export const generateMetadata = pageTitle("product");

export default async function ProductPage({ params }: PageProps<"/inventario/[id]">) {
  const t = await getTranslations("inventory");
  return (
    <section className="grid gap-8">
      <BackLink href="/inventario">{t("title")}</BackLink>
      <Suspense fallback={<p className="text-muted-foreground">{t("loadingOne")}</p>}>
        <Product params={params} />
      </Suspense>
    </section>
  );
}

async function Product({ params }: Pick<PageProps<"/inventario/[id]">, "params">) {
  const { id } = await params;
  const me = await getMe();
  const t = await getTranslations("inventory");
  if (!can(me, "inventory.view")) return <Forbidden what="inventory" />;
  const movementType = await getTranslations("enums.stockMovement");
  let product: ProductDto;
  let movements: StockMovementDto[];
  try {
    [product, movements] = await Promise.all([
      apiGet<ProductDto>(`/products/${encodeURIComponent(id)}`),
      apiGet<StockMovementDto[]>(`/products/${encodeURIComponent(id)}/movements`),
    ]);
  } catch (error) {
    if (error instanceof ApiError && (error.status === 404 || error.status === 400)) notFound();
    throw error;
  }
  const timeZone = me.organization.timezone;
  const signed = (v: string) => (Number(v) > 0 ? `+${formatQty(v)}` : formatQty(v));

  return (
    <>
      <div className="grid gap-1">
        <PageTitle>
          <span className="font-mono">{product.sku}</span> · {product.name}
        </PageTitle>
        <p className="text-muted-foreground">
          {[
            product.category,
            [product.brand, product.model].filter(Boolean).join(" ") || null,
            product.manufacturerRef && t("ref", { ref: product.manufacturerRef }),
            product.supplierName && t("from", { supplier: product.supplierName }),
            !product.active && t("inactiveCap"),
          ]
            .filter(Boolean)
            .join(" · ") || t("noCategory")}
        </p>
      </div>

      <dl className="grid max-w-4xl grid-cols-2 gap-4 sm:grid-cols-3 xl:grid-cols-5">
        {[
          [t("available"), formatQty(product.available, product.unit)],
          [t("onHand"), formatQty(product.onHand, product.unit)],
          [t("reserved"), formatQty(product.reserved, product.unit)],
          ...(product.costPrice !== null ? [[t("costPrice"), eur.format(Number(product.costPrice))]] : []),
          [t("sellPriceShort"), eur.format(Number(product.sellPrice))],
          ...(product.marginPct !== null ? [[t("margin"), formatPercent(product.marginPct)]] : []),
          ...(product.avgCost !== null ? [[t("avgCost"), eurCost.format(Number(product.avgCost))]] : []),
        ].map(([label, value]) => (
          <div key={label} className="rounded-xl bg-card p-4 ring-1 ring-border">
            <dt className="text-sm text-muted-foreground">{label}</dt>
            <dd className="text-lg font-medium tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      {product.lowStock && (
        <p>
          <DotBadge tone="wait">{t("belowMin")}</DotBadge>{" "}
          <span className="text-sm">{t("belowMinText", { min: formatQty(product.minStock, product.unit) })}</span>
        </p>
      )}

      <div className="flex flex-wrap items-start gap-4">
        {can(me, "inventory.manage") && <ProductActions item={product} detail />}
        {can(me, "inventory.manage") && (
          <CreateForm
            endpoint={`/products/${product.id}/entries`} schema="stockEntry"
            idempotent
            title={t("entry")}
            openLabel={t("recordEntry")}
            successText={t("entryRecorded")}
            fields={[
              { name: "quantity", label: t("quantityUnit", { unit: product.unit }), required: true, inputMode: "decimal" },
              { name: "unitCost", label: t("unitCost"), required: true, inputMode: "decimal" },
              { name: "reason", label: t("deliveryNote"), wide: true },
            ]}
          />
        )}
        {can(me, "inventory.adjust") && (
          <CreateForm
            endpoint={`/products/${product.id}/adjustments`} schema="stockAdjustment"
            idempotent
            title={t("adjustment")}
            openLabel={t("adjust")}
            openVariant="outline"
            successText={t("adjustmentRecorded")}
            fields={[
              { name: "quantity", label: t("quantityUnit", { unit: product.unit }), required: true, hint: t("adjustHint") },
              { name: "reason", label: t("reason"), required: true, wide: true, hint: t("reasonHint") },
            ]}
          />
        )}
      </div>

      <div className="grid gap-3">
        <SectionTitle>{t("movements")}</SectionTitle>
        <p className="text-sm text-muted-foreground">{t("movementsHint")}</p>
        <DataTable
          rows={movements}
          rowKey={(m) => m.id}
          empty={t("noMovements")}
          columns={[
            { header: t("date"), className: "tabular-nums", cell: (m) => formatDateTime(m.createdAt, timeZone) },
            { header: t("type"), cell: (m) => movementType(m.type) },
            { header: t("onHand"), kind: "number", cell: (m) => (Number(m.onHandDelta) ? signed(m.onHandDelta) : null) },
            { header: t("reserved"), kind: "number", cell: (m) => (Number(m.reservedDelta) ? signed(m.reservedDelta) : null) },
            { header: t("unitCostShort"), kind: "number", show: product.avgCost !== null, cell: (m) => m.unitCost && eurCost.format(Number(m.unitCost)) },
            {
              header: t("workOrderOrInvoice"),
              cell: (m) =>
                (m.workOrderId || m.invoiceId) && (
                  <Link
                    href={m.workOrderId ? `/ordenes/${m.workOrderId}` : `/facturas/${m.invoiceId}`}
                    className="font-mono underline-offset-4 hover:underline"
                  >
                    {m.workOrderCode ?? m.invoiceCode}
                  </Link>
                ),
            },
            { header: t("detail"), className: "whitespace-normal text-muted-foreground", cell: (m) => [m.actorName, m.reason].filter(Boolean).join(" · ") },
          ]}
        />
      </div>
    </>
  );
}
