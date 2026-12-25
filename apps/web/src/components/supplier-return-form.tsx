"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Undo2 } from "lucide-react";
import { createSupplierReturnSchema, type DeliveryNoteDto } from "@motorops/shared";
import { FormField } from "@/components/form-field";
import { SideModal } from "@/components/side-modal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useApiAction } from "@/hooks/use-api-action";
import { formatQty } from "@/lib/format";
import "@/lib/zod";

/** Returning part of a delivery note to the supplier: one quantity per line; blank, that line stays. */
export function SupplierReturnForm({ id, lines, today }: { id: string; lines: DeliveryNoteDto["lines"]; today: string }) {
  const locale = useLocale();
  const t = useTranslations("deliveryNotes");
  const tc = useTranslations("common");
  const { run, pending } = useApiAction();
  const [key, setKey] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const chosen = lines.map((l) => ({ movementId: l.id, quantity: String(data.get(l.id)).replace(",", ".").trim() })).filter((l) => l.quantity);
    const body = { lines: chosen, reason: data.get("reason"), reference: data.get("reference"), returnedOn: data.get("returnedOn"), idempotencyKey: key };
    const parsed = createSupplierReturnSchema.safeParse(body);
    const found: Record<string, string> = {};
    for (const { path, message } of parsed.error?.issues ?? []) {
      // Without any quantity, the warning goes on the first line.
      if (path[0] === "lines") found[path.length > 1 ? chosen[Number(path[1])].movementId : lines[0].id] = path.length > 1 ? message : t("returnNothing");
      else found[String(path[0])] = message;
    }
    for (const l of lines) {
      const quantity = chosen.find((c) => c.movementId === l.id)?.quantity;
      if (quantity && Number(quantity) > Number(l.returnable)) found[l.id] = t("returnTooMany", { max: formatQty(l.returnable, l.unit) });
    }
    setErrors(found);
    if (Object.keys(found).length) return;
    const res = await run("POST", `/delivery-notes/${id}/returns`, body, { redirectTo: "/compras/albaranes/{id}", success: t("returned") });
    if (res.ok) setKey(null);
  }

  return (
    <>
      <Button
        variant="outline"
        onClick={() => {
          setErrors({});
          setKey(crypto.randomUUID());
        }}
      >
        <Undo2 strokeWidth={1.5} aria-hidden />
        {t("return")}
      </Button>
      <SideModal open={!!key} title={t("return")} description={t("returnHint")} onClose={() => setKey(null)}>
        <form onSubmit={onSubmit} className="grid gap-4" noValidate>
          {lines.map((l) => (
            <FormField key={l.id} name={l.id} label={`${l.sku} · ${l.name}`} hint={t("returnUpTo", { max: formatQty(l.returnable, l.unit, locale) })} error={errors[l.id]}>
              <Input name={l.id} inputMode="decimal" autoComplete="off" />
            </FormField>
          ))}
          <FormField name="reason" label={t("returnReason")} hint={t("returnReasonHint")} error={errors.reason}>
            <Textarea name="reason" rows={2} />
          </FormField>
          <FormField name="reference" label={t("returnReference")} hint={t("returnReferenceHint")} error={errors.reference}>
            <Input name="reference" autoComplete="off" />
          </FormField>
          <FormField name="returnedOn" label={t("returnedOn")} error={errors.returnedOn}>
            <Input name="returnedOn" type="date" defaultValue={today} />
          </FormField>
          <div className="flex gap-2 pt-1">
            <Button type="submit" disabled={pending}>
              {pending ? tc("saving") : t("returnSubmit")}
            </Button>
            <Button type="button" variant="ghost" onClick={() => setKey(null)}>
              {tc("cancel")}
            </Button>
          </div>
        </form>
      </SideModal>
    </>
  );
}
