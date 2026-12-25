"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { publicBookingSchema } from "@motorops/shared";
import { FormField } from "@/components/form-field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { useApiAction } from "@/hooks/use-api-action";

type Day = { date: string; label: string; slots: { iso: string; time: string }[] };

/** Day, free time and the customer's details. The API checks again that the time is still free. */
export function BookingForm({ path, days }: { path: string; days: Day[] }) {
  const t = useTranslations("publicBooking");
  const locale = useLocale();
  const router = useRouter();
  const { run, pending, fail } = useApiAction();
  const [date, setDate] = useState("");
  const [slot, setSlot] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [done, setDone] = useState<{ day: string; time: string } | null>(null);
  // After refreshing, the chosen day may have filled up.
  const day = days.find((d) => d.date === date) ?? days[0];
  const chosen = day?.slots.find((s) => s.iso === slot);

  if (done) {
    return (
      <div role="status" className="grid gap-2 rounded-xl bg-card p-5 ring-1 ring-border">
        <h2 className="text-lg font-semibold text-positive">{t("doneTitle")}</h2>
        <p>{t("doneText", done)}</p>
      </div>
    );
  }
  if (!day) return <p className="rounded-xl bg-card p-5 ring-1 ring-border">{t("noSlots")}</p>;

  async function submit(form: HTMLFormElement) {
    const body = { ...Object.fromEntries(new FormData(form)), startAt: chosen?.iso ?? "", locale };
    const parsed = publicBookingSchema.safeParse(body);
    const found = Object.fromEntries((parsed.error?.issues ?? []).map((i) => [String(i.path[0]), i.path[0] === "startAt" ? t("chooseTime") : i.message]).reverse());
    setErrors(found);
    if (!parsed.success) {
      const first = Object.keys(body).find((name) => found[name] && name !== "startAt");
      (form.elements.namedItem(first ?? "slot") as HTMLElement | RadioNodeList | null as HTMLElement | null)?.focus?.();
      return;
    }
    const res = await run("POST", path, body, {
      refresh: false,
      onError: ({ status }) => {
        if (status !== 409 && status !== 429) return false;
        fail(t(status === 409 ? "taken" : "tooMany"));
        if (status === 409) {
          setSlot("");
          router.refresh();
        }
        return true;
      },
    });
    if (res.ok) setDone({ day: day.label, time: chosen!.time });
  }

  const field = (name: string) => ({ name, label: t(name as "name"), error: errors[name], required: true });
  return (
    <form
      noValidate
      className="grid gap-6 rounded-xl bg-card p-5 ring-1 ring-border"
      onSubmit={(e) => {
        e.preventDefault();
        void submit(e.currentTarget);
      }}
    >
      <FormField name="date" label={t("day")}>
        <NativeSelect
          className="w-full"
          value={day.date}
          onChange={(e) => {
            setDate(e.target.value);
            setSlot("");
          }}
        >
          {days.map((d) => (
            <NativeSelectOption key={d.date} value={d.date}>
              {d.label}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </FormField>
      <fieldset className="grid gap-2" aria-describedby={errors.startAt && !chosen ? "slot-error" : undefined}>
        <legend className="mb-2 text-sm font-medium">{t("time")}</legend>
        <div className="flex flex-wrap gap-2">
          {day.slots.map((s) => (
            <label
              key={s.iso}
              className="cursor-pointer rounded-lg px-4 py-2.5 tabular-nums ring-1 ring-border transition-colors hover:bg-muted has-checked:bg-primary has-checked:text-primary-foreground has-focus-visible:ring-2 has-focus-visible:ring-ring"
            >
              <input type="radio" name="slot" value={s.iso} checked={slot === s.iso} onChange={() => setSlot(s.iso)} className="sr-only" />
              {s.time}
            </label>
          ))}
        </div>
        {errors.startAt && !chosen && (
          <p id="slot-error" className="text-sm font-medium text-destructive">
            {errors.startAt}
          </p>
        )}
      </fieldset>
      <div className="grid gap-5 sm:grid-cols-2">
        <FormField {...field("name")} className="sm:col-span-2">
          <Input name="name" autoComplete="name" maxLength={120} required />
        </FormField>
        <FormField {...field("phone")}>
          <Input name="phone" type="tel" autoComplete="tel" maxLength={20} required />
        </FormField>
        <FormField {...field("email")} hint={t("emailHint")}>
          <Input name="email" type="email" autoComplete="email" maxLength={180} required />
        </FormField>
        <FormField {...field("plate")} className="sm:col-span-2">
          <Input name="plate" autoComplete="off" autoCapitalize="characters" maxLength={15} required className="uppercase sm:max-w-48" />
        </FormField>
        <FormField {...field("make")}>
          <Input name="make" autoComplete="off" maxLength={60} required />
        </FormField>
        <FormField {...field("model")}>
          <Input name="model" autoComplete="off" maxLength={60} required />
        </FormField>
        <FormField {...field("reason")} hint={t("reasonHint")} className="sm:col-span-2">
          <Textarea name="reason" rows={3} maxLength={500} required />
        </FormField>
      </div>
      {/* Trap for bots: out of sight, of the keyboard and of screen readers. */}
      <div aria-hidden className="absolute -left-[9999px]">
        <input name="website" tabIndex={-1} autoComplete="off" />
      </div>
      <div className="grid gap-3">
        <p className="text-sm text-muted-foreground">{t("privacy")}</p>
        <Button type="submit" size="lg" disabled={pending} className="w-full sm:w-fit">
          {t(pending ? "sending" : "submit")}
        </Button>
      </div>
    </form>
  );
}
