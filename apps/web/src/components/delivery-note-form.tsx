"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Plus, X } from "lucide-react";
import { createDeliveryNoteSchema } from "@motorops/shared";
import { EntityPicker } from "@/components/entity-picker";
import { FormField } from "@/components/form-field";
import { SideModal } from "@/components/side-modal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useApiAction } from "@/hooks/use-api-action";
import "@/lib/zod";

const emptyLine = () => ({ key: crypto.randomUUID(), productId: "", quantity: "", unitCost: "" });
const decimal = (v: string) => v.replace(",", ".").trim();

/** New delivery note without an order: `CreateForm` has no lines, so this form carries its own. */
export function DeliveryNoteForm({ today }: { today: string }) {
  const t = useTranslations("deliveryNotes");
  const tc = useTranslations("common");
  const { run, pending } = useApiAction();
  const [open, setOpen] = useState(false);
  const [key, setKey] = useState("");
  const [supplierId, setSupplierId] = useState("");
  const [lines, setLines] = useState<ReturnType<typeof emptyLine>[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});

  function start() {
    setKey(crypto.randomUUID());
    setSupplierId("");
    setLines([emptyLine()]);
    setErrors({});
    setOpen(true);
  }

  const setLine = (index: number, patch: Partial<ReturnType<typeof emptyLine>>) => setLines((all) => all.map((l, i) => (i === index ? { ...l, ...patch } : l)));

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const body = {
      supplierId,
      reference: data.get("reference"),
      receivedOn: data.get("receivedOn"),
      notes: data.get("notes"),
      lines: lines.map((l) => ({ productId: l.productId, quantity: decimal(l.quantity), unitCost: decimal(l.unitCost) })),
      idempotencyKey: key,
    };
    const parsed = createDeliveryNoteSchema.safeParse(body);
    setErrors(parsed.success ? {} : Object.fromEntries(parsed.error.issues.map((i) => [i.path.join("."), i.message])));
    if (!parsed.success) return;
    const res = await run("POST", "/delivery-notes", body, { redirectTo: "/compras/albaranes/{id}", success: t("created") });
    if (res.ok) setOpen(false);
  }

  return (
    <div>
      <Button onClick={start}>
        <Plus strokeWidth={1.5} aria-hidden />
        {t("new")}
      </Button>
      <SideModal open={open} title={t("newTitle")} description={t("newHint")} onClose={() => setOpen(false)}>
        <form onSubmit={onSubmit} className="grid gap-4" noValidate>
          <FormField name="supplierId" label={t("supplier")} error={errors.supplierId}>
            <EntityPicker name="supplierId" picker="supplier" required value={supplierId} onChange={setSupplierId} />
          </FormField>
          <FormField name="reference" label={t("reference")} hint={t("referenceHint")} error={errors.reference}>
            <Input name="reference" autoComplete="off" />
          </FormField>
          <FormField name="receivedOn" label={t("receivedOn")} error={errors.receivedOn}>
            <Input name="receivedOn" type="date" defaultValue={today} />
          </FormField>
          {lines.map((l, i) => (
            <fieldset key={l.key} className="grid gap-3 rounded-lg border p-4">
              <legend className="sr-only">{t("partN", { n: i + 1 })}</legend>
              <FormField name={`product-${i}`} label={t("partN", { n: i + 1 })} error={errors[`lines.${i}.productId`]}>
                <EntityPicker name={`product-${i}`} picker="product" required value={l.productId} onChange={(id) => setLine(i, { productId: id })} />
              </FormField>
              <div className="grid grid-cols-2 gap-3">
                <FormField name={`quantity-${i}`} label={t("quantity")} error={errors[`lines.${i}.quantity`]}>
                  <Input inputMode="decimal" value={l.quantity} onChange={(e) => setLine(i, { quantity: e.target.value })} />
                </FormField>
                <FormField name={`unitCost-${i}`} label={t("unitCost")} error={errors[`lines.${i}.unitCost`]}>
                  <Input inputMode="decimal" value={l.unitCost} onChange={(e) => setLine(i, { unitCost: e.target.value })} />
                </FormField>
              </div>
              {lines.length > 1 && (
                <Button type="button" variant="ghost" className="justify-self-start" onClick={() => setLines((all) => all.filter((x) => x.key !== l.key))}>
                  <X strokeWidth={1.5} aria-hidden />
                  {t("removeLine", { n: i + 1 })}
                </Button>
              )}
            </fieldset>
          ))}
          <Button type="button" variant="outline" className="justify-self-start" onClick={() => setLines((all) => [...all, emptyLine()])}>
            <Plus strokeWidth={1.5} aria-hidden />
            {t("addLine")}
          </Button>
          <FormField name="notes" label={t("notes")} error={errors.notes}>
            <Textarea name="notes" rows={3} />
          </FormField>
          <div className="flex gap-2 pt-1">
            <Button type="submit" disabled={pending}>
              {pending ? tc("saving") : tc("save")}
            </Button>
            <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
              {tc("cancel")}
            </Button>
          </div>
        </form>
      </SideModal>
    </div>
  );
}
