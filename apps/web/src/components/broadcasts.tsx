"use client";

import { useState } from "react";
import { Plus, X } from "lucide-react";
import { useTranslations } from "next-intl";
import {
  BROADCAST_CATEGORIES,
  BROADCAST_SEGMENTS,
  BROADCAST_VARIABLES,
  CHANNELS,
  createBroadcastSchema,
  zonedToUtc,
  type BroadcastSegment,
  type Channel,
} from "@motorops/shared";
import { SideModal } from "@/components/side-modal";
import { EntityPicker } from "@/components/entity-picker";
import { FormField } from "@/components/form-field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { useApiAction } from "@/hooks/use-api-action";

/**
 * New broadcast. It does not use CreateForm because several customers can be picked by hand; it validates with
 * the same schema as the API (`createBroadcastSchema`) and the API validates again.
 */
export function BroadcastForm({ canPickCustomers, timeZone }: { canPickCustomers: boolean; timeZone: string }) {
  const t = useTranslations("broadcasts");
  const enums = useTranslations("enums");
  const vars = useTranslations("notifications.vars");
  const { run, pending } = useApiAction();
  const [open, setOpen] = useState(false);
  const [v, setV] = useState({
    category: "SERVICE",
    channel: "EMAIL" as Channel,
    fallbackChannel: "",
    subject: "",
    body: "",
    scheduledFor: "",
    segment: "ALL" as BroadcastSegment,
    recentMonths: "6",
    sendFrom: "09:00",
    sendUntil: "20:00",
    skipWeekends: "true",
  });
  const [selected, setSelected] = useState<{ id: string; name: string }[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const set = (k: keyof typeof v) => (e: { target: { value: string } }) => setV((x) => ({ ...x, [k]: e.target.value }));

  const body = {
    category: v.category,
    channel: v.channel,
    fallbackChannel: v.fallbackChannel || null,
    subject: v.subject,
    body: v.body,
    scheduledFor: v.scheduledFor ? zonedToUtc(v.scheduledFor, timeZone) : "",
    segment: v.segment,
    recentMonths: v.segment === "RECENT" ? v.recentMonths : null,
    customerIds: v.segment === "SELECTED" ? selected.map((c) => c.id) : undefined,
    sendFrom: v.sendFrom || null,
    sendUntil: v.sendUntil || null,
    skipWeekends: v.skipWeekends,
  };
  // WhatsApp only allows starting a conversation with an approved template, and a broadcast is free text: it goes through the fallback.
  const channelLabel = (c: Channel) => (c === "EMAIL" ? enums(`channel.${c}`) : t("notConnected", { channel: enums(`channel.${c}`) }));

  return (
    <>
      <Button onClick={() => setOpen(true)}>
        <Plus strokeWidth={1.5} aria-hidden />
        {t("add")}
      </Button>
      <SideModal open={open} title={t("new")} onClose={() => setOpen(false)}>
    <form
      className="grid gap-4"
      noValidate
      onSubmit={async (e) => {
        e.preventDefault();
        const parsed = createBroadcastSchema.safeParse(body);
        if (!parsed.success) {
          setErrors(Object.fromEntries(parsed.error.issues.map((i) => [String(i.path[0]), i.message])));
          return;
        }
        setErrors({});
        const res = await run("POST", "/broadcasts", body, { success: t("created") });
        if (res.ok) setOpen(false);
      }}
    >
      <div className="grid gap-4">
        <FormField name="b-category" label={t("category")} hint={t(v.category === "PROMOTIONS" ? "promotionsHint" : "serviceHint")} error={errors.category}>
          <NativeSelect value={v.category} onChange={set("category")}>
            {BROADCAST_CATEGORIES.map((c) => (
              <NativeSelectOption key={c} value={c}>
                {t(`categories.${c}`)}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </FormField>
        <FormField name="b-when" label={t("scheduledFor")} hint={t("windowHint")} error={errors.scheduledFor}>
          <Input type="datetime-local" value={v.scheduledFor} onChange={set("scheduledFor")} required />
        </FormField>
        <FormField name="b-channel" label={t("channel")} error={errors.channel}>
          <NativeSelect value={v.channel} onChange={set("channel")}>
            {CHANNELS.map((c) => (
              <NativeSelectOption key={c} value={c}>
                {channelLabel(c)}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </FormField>
        <FormField name="b-fallback" label={t("fallbackChannel")} error={errors.fallbackChannel}>
          <NativeSelect value={v.fallbackChannel} onChange={set("fallbackChannel")}>
            <NativeSelectOption value="">{t("none")}</NativeSelectOption>
            {CHANNELS.map((c) => (
              <NativeSelectOption key={c} value={c}>
                {channelLabel(c)}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </FormField>
        <FormField name="b-subject" label={t("subject")} hint={t("subjectHint")} error={errors.subject} >
          <Input value={v.subject} onChange={set("subject")} maxLength={200} />
        </FormField>
        <FormField
          name="b-body"
          label={t("body")}
          hint={t("variablesHint", { list: BROADCAST_VARIABLES.map((x) => `{{${x}}} (${vars(x as never)})`).join(", ") })}
          error={errors.body}
          
        >
          <Textarea value={v.body} onChange={set("body")} rows={6} maxLength={5000} required />
        </FormField>
        <FormField name="b-segment" label={t("segment")} error={errors.segment}>
          <NativeSelect value={v.segment} onChange={set("segment")}>
            {BROADCAST_SEGMENTS.map((s) => (
              <NativeSelectOption key={s} value={s}>
                {t(`segments.${s}`, { months: v.recentMonths || "N" })}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </FormField>
        {v.segment === "RECENT" && (
          <FormField name="b-months" label={t("recentMonths")} error={errors.recentMonths}>
            <Input type="number" inputMode="numeric" min={1} max={120} value={v.recentMonths} onChange={set("recentMonths")} />
          </FormField>
        )}
        {v.segment === "SELECTED" && (
          <fieldset className="grid gap-2">
            <legend className="text-sm">{t("pickCustomers", { n: selected.length })}</legend>
            {canPickCustomers && (
              // The key changes with each choice: the search empties and is ready for the next one.
              <EntityPicker
                key={selected.length}
                name="b-customers"
                picker="customer"
                value=""
                required
                aria-label={t("filterCustomers")}
                onChange={(id, name) => setSelected((s) => (s.some((c) => c.id === id) ? s : [...s, { id, name }]))}
              />
            )}
            <ul className="flex flex-wrap gap-1.5">
              {selected.map((c) => (
                <li key={c.id} className="inline-flex h-8 items-center gap-1 rounded-md bg-background pl-2 text-sm ring-1 ring-border">
                  {c.name}
                  <button type="button" aria-label={t("removeCustomer", { name: c.name })} className="grid size-8 place-items-center text-muted-foreground hover:text-foreground" onClick={() => setSelected((s) => s.filter((x) => x.id !== c.id))}>
                    <X className="size-3.5" strokeWidth={1.5} aria-hidden />
                  </button>
                </li>
              ))}
            </ul>
            {errors.customerIds && <p className="text-sm text-destructive">{errors.customerIds}</p>}
          </fieldset>
        )}
        <FormField name="b-from" label={t("sendFrom")} error={errors.sendFrom}>
          <Input type="time" value={v.sendFrom} onChange={set("sendFrom")} />
        </FormField>
        <FormField name="b-until" label={t("sendUntil")} error={errors.sendUntil}>
          <Input type="time" value={v.sendUntil} onChange={set("sendUntil")} />
        </FormField>
        <FormField name="b-weekends" label={t("weekends")}>
          <NativeSelect value={v.skipWeekends} onChange={set("skipWeekends")}>
            <NativeSelectOption value="true">{t("weekendsSkip")}</NativeSelectOption>
            <NativeSelectOption value="false">{t("weekendsSend")}</NativeSelectOption>
          </NativeSelect>
        </FormField>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={pending}>
          {t("schedule")}
        </Button>
        <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
          {t("cancelForm")}
        </Button>
      </div>
    </form>
      </SideModal>
    </>
  );
}
