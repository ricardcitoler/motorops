"use client";

import { useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { barcodeVariants, type PurchaseOrderLineDto, type PurchaseOrderStatus, type SupplierInvoiceSummaryDto } from "@motorops/shared";
import { ScanButton } from "@/components/barcode-scanner";
import { DotBadge, type Tone } from "@/components/dot-badge";
import { FormField } from "@/components/form-field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SectionTitle } from "@/components/section";
import { useApiAction } from "@/hooks/use-api-action";
import { formatQty } from "@/lib/format";

const TONE: Record<PurchaseOrderStatus, Tone> = { DRAFT: "idle", SENT: "wait", PARTIAL: "wait", RECEIVED: "done", CANCELLED: "off" };

export function PurchaseStatus({ status }: { status: PurchaseOrderStatus }) {
  const t = useTranslations("enums.purchaseOrderStatus");
  return <DotBadge tone={TONE[status]}>{t(status)}</DotBadge>;
}

/** Status of a supplier invoice: draft or what is left to pay; overdue, in red. */
export function SupplierInvoiceStatus({ invoice: i }: { invoice: SupplierInvoiceSummaryDto }) {
  const t = useTranslations();
  const status = i.paymentStatus ?? "DRAFT";
  return (
    <DotBadge tone={status === "DRAFT" ? "idle" : status === "PAID" ? "done" : i.overdue ? "error" : "wait"}>
      {t(`enums.supplierInvoiceStatus.${status}`)}
      {i.overdue && ` · ${t("supplierInvoices.overdue")}`}
    </DotBadge>
  );
}

/** Receipt: one quantity per pending line (by default, what is missing). Lines at 0 are not sent. */
export function ReceiveForm({ orderId, lines, today }: { orderId: string; lines: PurchaseOrderLineDto[]; today: string }) {
  const locale = useLocale();
  const { run, pending, fail } = useApiAction();
  const t = useTranslations("purchases.receive");
  const ts = useTranslations("scanner");
  const [key] = useState(() => crypto.randomUUID());
  const form = useRef<HTMLFormElement>(null);
  const counting = useRef(false);
  const open = lines.filter((l) => Number(l.received) < Number(l.quantity)).map((l) => ({ ...l, left: String(Number(l.quantity) - Number(l.received)) }));

  /** Each reading adds one unit to its line, up to what is missing. The first one sets to zero whatever was not changed by hand. */
  function count(code: string) {
    const input = (l: { id: string }) => form.current!.elements.namedItem(l.id) as HTMLInputElement;
    const value = (l: { id: string }) => Number(input(l).value.replace(",", ".")) || 0;
    const codes = barcodeVariants(code);
    const matches = open.filter((l) => l.barcode && codes.includes(l.barcode));
    if (!matches.length) return ts("notInOrder", { code });
    if (!counting.current) {
      counting.current = true;
      for (const l of open) if (input(l).value === l.left) input(l).value = "0";
    }
    // The same part can be on several lines (warehouse and work order): one is filled and then the other.
    const line = matches.find((l) => value(l) < Number(l.left));
    if (!line) return ts("complete", { sku: matches[0].sku, left: formatQty(matches[0].left, matches[0].unit) });
    const n = Math.min(value(line) + 1, Number(line.left));
    input(line).value = String(n);
    return ts("counted", { sku: line.sku, n, left: formatQty(line.left, line.unit) });
  }

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const body = open.map((l) => ({ lineId: l.id, quantity: String(data.get(l.id) ?? "").replace(",", ".").trim() })).filter((l) => Number(l.quantity) > 0);
    if (!body.length) return fail(t("empty"));
    await run("POST", `/purchase-orders/${orderId}/receipts`, { lines: body, reference: data.get("reference"), receivedOn: data.get("receivedOn") || undefined, idempotencyKey: key }, { success: t("done") });
  }

  return (
    <form ref={form} onSubmit={onSubmit} className="grid gap-4 rounded-xl bg-card p-5 ring-1 ring-border">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="grid gap-1">
          <SectionTitle>{t("title")}</SectionTitle>
          <p className="text-sm text-muted-foreground">{t("hint")}</p>
        </div>
        <ScanButton label={ts("receiveOpen")} hint={ts("receiveHint")} onCode={count} />
      </div>
      <div className="grid max-w-xl gap-4 sm:grid-cols-2">
        <FormField name="reference" label={t("reference")}>
          <Input name="reference" maxLength={60} autoComplete="off" />
        </FormField>
        <FormField name="receivedOn" label={t("receivedOn")}>
          <Input name="receivedOn" type="date" defaultValue={today} required />
        </FormField>
      </div>
      <div className="grid gap-2">
        {open.map((l) => (
          <label key={l.id} className="grid grid-cols-[minmax(0,1fr)_7rem] items-center gap-3 text-sm">
            <span className="min-w-0 break-words">
              <span className="font-mono text-muted-foreground">{l.sku}</span> {l.name}
              <span className="text-muted-foreground">
                {" "}
                · {t("left", { qty: formatQty(l.left, l.unit, locale) })}
                {l.workOrderCode && ` · ${t("forWorkOrder", { code: l.workOrderCode })}`}
              </span>
            </span>
            <Input name={l.id} defaultValue={l.left} inputMode="decimal" aria-label={t("received", { sku: l.sku })} className="text-right tabular-nums" />
          </label>
        ))}
      </div>
      <div>
        <Button type="submit" disabled={pending}>
          {t("submit")}
        </Button>
      </div>
    </form>
  );
}
