"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { CarFront } from "lucide-react";
import { normalizePlate, PRIORITIES, receptionSchema, VEHICLE_KINDS, zonedToUtc, type Page, type VehicleDto, type VehicleKind, type WorkOrderSummaryDto } from "@motorops/shared";
import { EntityPicker } from "@/components/entity-picker";
import { FormField } from "@/components/form-field";
import { Plate } from "@/components/plate";
import { SideModal } from "@/components/side-modal";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { useApiAction } from "@/hooks/use-api-action";
import { apiGet } from "@/lib/api.client";
import "@/lib/zod";

/** What the workshop has with that plate or serial number. `tag` is the text searched for. */
interface Lookup {
  tag: string;
  vehicle: VehicleDto | null;
  open: WorkOrderSummaryDto[];
}

const clean = (tag: string) => tag.trim().toUpperCase();

async function find(tag: string): Promise<Lookup | undefined> {
  const found = await apiGet<Page<VehicleDto>>(`/vehicles?${new URLSearchParams({ q: tag, pageSize: "100" })}`);
  if (!found) return undefined;
  // ponytail: two machines of different makes with the same serial number are possible; the first comes up and the other is opened from its page.
  const vehicle = found.items.find((v) => v.plate === normalizePlate(tag)) ?? found.items.find((v) => v.vin === tag) ?? null;
  const orders = vehicle && (await apiGet<Page<WorkOrderSummaryDto>>(`/work-orders?${new URLSearchParams({ vehicleId: vehicle.id, open: "true" })}`));
  return { tag, vehicle, open: orders?.items ?? [] };
}

/** Receiving a vehicle at the front desk: it starts with the plate and only asks for what the workshop does not know yet. */
export function ReceptionForm({ newCustomers, timeZone }: { newCustomers: boolean; timeZone: string }) {
  const t = useTranslations("reception");
  const tw = useTranslations("workOrders");
  const tv = useTranslations("vehicles");
  const tcu = useTranslations("customers");
  const tc = useTranslations("common");
  const te = useTranslations("errors");
  const priority = useTranslations("enums.priority");
  const { run, pending, fail } = useApiAction();
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<VehicleKind>("VEHICLE");
  const [text, setText] = useState("");
  const [lookup, setLookup] = useState<Lookup | null>(null);
  const [customerId, setCustomerId] = useState("");
  const [isNew, setIsNew] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const latest = useRef("");

  const tag = clean(text);
  // The answer to an earlier text does not apply to what is typed now.
  const known = lookup?.tag === tag ? lookup : null;
  const vehicle = known?.vehicle ?? null;
  const machine = (vehicle?.kind ?? kind) === "MACHINE";

  async function search(value: string) {
    const result = await find(value);
    if (latest.current === value) setLookup(result ?? null);
    return result;
  }

  // Searches while typing, with a pause so as not to launch a request per key.
  useEffect(() => {
    latest.current = tag;
    if (!open || !tag) return;
    const id = setTimeout(() => void search(tag), 300);
    return () => clearTimeout(id);
  }, [open, tag]);

  function start() {
    setKind("VEHICLE");
    setText("");
    setLookup(null);
    setCustomerId("");
    setIsNew(false);
    setErrors({});
    setOpen(true);
  }

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const value = (name: string) => String(data.get(name) ?? "").trim() || null;
    if (!known && tag) {
      // They saved before the answer arrived: what was found is shown and they save again.
      if (!(await search(tag))) fail(te("unavailable"));
      return;
    }
    const promised = value("promisedAt");
    const plate = kind === "VEHICLE" ? tag : value("plate");
    const owner = vehicle?.customerId ? {} : isNew ? { customer: { name: value("name") ?? "", phone: value("phone"), email: value("email") } } : { customerId: customerId || null };
    const body = {
      ...(vehicle ? { vehicleId: vehicle.id } : { vehicle: { kind, plate, vin: machine ? tag : null, make: value("make") ?? "", model: value("model") ?? "" } }),
      ...owner,
      complaint: value("complaint") ?? "",
      odometerIn: value("odometerIn"),
      priority: value("priority"),
      promisedAt: promised && zonedToUtc(promised, timeZone),
    };
    const parsed = receptionSchema.safeParse(body);
    const issues = parsed.success ? {} : Object.fromEntries(parsed.error.issues.map((i) => [i.path.join("."), i.message]));
    if (vehicle && !vehicle.customerId && !isNew && !customerId) issues.customerId = t("customerMissing");
    setErrors(issues);
    if (Object.keys(issues).length) return;
    const res = await run("POST", "/work-orders/reception", body, { redirectTo: "/ordenes/{id}", success: tw("created") });
    if (res.ok) setOpen(false);
  }

  return (
    <div>
      <Button onClick={start}>
        <CarFront strokeWidth={1.5} aria-hidden />
        {t("open")}
      </Button>
      <SideModal open={open} title={t("open")} description={t("hint")} onClose={() => setOpen(false)}>
        <form onSubmit={onSubmit} className="grid gap-5" noValidate>
          <FormField name="kind" label={t("kind")}>
            <NativeSelect value={kind} onChange={(e) => setKind(e.target.value as VehicleKind)} className="w-full">
              {VEHICLE_KINDS.map((k) => (
                <NativeSelectOption key={k} value={k}>
                  {t(`kinds.${k}`)}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </FormField>
          <FormField name="tag" label={kind === "MACHINE" ? tv("serial") : tv("plate")} required error={errors[kind === "MACHINE" ? "vehicle.vin" : "vehicle.plate"]}>
            <Input value={text} onChange={(e) => setText(e.target.value)} autoComplete="off" autoCapitalize="characters" autoFocus className="font-mono uppercase" />
          </FormField>
          <div aria-live="polite" className="grid gap-3 empty:hidden">
            {vehicle && (
              <div className="grid gap-1 rounded-md border px-3 py-2 text-sm">
                <span className="flex flex-wrap items-center gap-2">
                  <Plate plate={vehicle.plate} serial={vehicle.vin} />
                  {vehicle.make} {vehicle.model}
                </span>
                <span className="text-muted-foreground">{vehicle.customerName ?? t("noOwner")}</span>
              </div>
            )}
            {known && known.open.length > 0 && (
              <Alert>
                <AlertDescription>
                  {t("alreadyOpen")}{" "}
                  {known.open.map((w) => (
                    <Link key={w.id} href={`/ordenes/${w.id}`} onClick={() => setOpen(false)} className="mr-2 underline underline-offset-4">
                      {w.code}
                    </Link>
                  ))}
                </AlertDescription>
              </Alert>
            )}
            {known && !vehicle && <p className="text-sm text-muted-foreground">{t("unknown")}</p>}
          </div>

          {known && !vehicle && (
            <>
              {kind === "MACHINE" && (
                <FormField name="plate" label={tv("plate")} hint={tv("machinePlateHint")} error={errors["vehicle.plate"]}>
                  <Input name="plate" autoComplete="off" />
                </FormField>
              )}
              <div className="grid grid-cols-2 gap-3">
                <FormField name="make" label={tv("make")} required error={errors["vehicle.make"]}>
                  <Input name="make" autoComplete="off" />
                </FormField>
                <FormField name="model" label={tv("model")} required error={errors["vehicle.model"]}>
                  <Input name="model" autoComplete="off" />
                </FormField>
              </div>
            </>
          )}

          {known && !vehicle?.customerId && (
            <fieldset className="grid gap-4 rounded-lg border p-4">
              <legend className="px-1 text-sm font-medium">{tv("customer")}</legend>
              {isNew ? (
                <>
                  <FormField name="name" label={tcu("name")} required error={errors["customer.name"]}>
                    <Input name="name" autoComplete="off" />
                  </FormField>
                  <FormField name="phone" label={tcu("phone")} error={errors["customer.phone"]}>
                    <Input name="phone" type="tel" autoComplete="off" />
                  </FormField>
                  <FormField name="email" label={tcu("email")} error={errors["customer.email"]}>
                    <Input name="email" type="email" autoComplete="off" />
                  </FormField>
                </>
              ) : (
                <FormField name="customerId" label={t("existingCustomer")} required error={errors.customerId}>
                  <EntityPicker name="customerId" picker="customer" required value={customerId} onChange={setCustomerId} />
                </FormField>
              )}
              {newCustomers && (
                <Button
                  type="button"
                  variant="outline"
                  className="justify-self-start"
                  onClick={() => {
                    setCustomerId("");
                    setIsNew(!isNew);
                  }}
                >
                  {isNew ? t("pickCustomer") : t("newCustomer")}
                </Button>
              )}
            </fieldset>
          )}

          <FormField name="complaint" label={tw("complaint")} required error={errors.complaint}>
            <Textarea name="complaint" rows={3} />
          </FormField>
          <div className="grid grid-cols-2 gap-3">
            <FormField name="odometerIn" label={machine ? tw("hoursIn") : tw("odometerIn")} error={errors.odometerIn}>
              <Input name="odometerIn" type="number" inputMode="numeric" min={0} />
            </FormField>
            <FormField name="priority" label={tw("priority")}>
              <NativeSelect name="priority" defaultValue="NORMAL" className="w-full">
                {PRIORITIES.map((p) => (
                  <NativeSelectOption key={p} value={p}>
                    {priority(p)}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </FormField>
          </div>
          <FormField name="promisedAt" label={tw("promisedAt")} hint={tw("promisedHint")} error={errors.promisedAt}>
            <Input name="promisedAt" type="datetime-local" />
          </FormField>
          <div className="sticky -bottom-5 -mx-5 -mb-5 flex gap-2 border-t bg-card px-5 py-4">
            <Button type="submit" disabled={pending}>
              {pending ? tc("saving") : t("submit")}
            </Button>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              {tc("cancel")}
            </Button>
          </div>
        </form>
      </SideModal>
    </div>
  );
}
