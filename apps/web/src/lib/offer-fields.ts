import { BILLING_PERIODS, CONTRACT_TYPES, MACHINE_OFFER_DAYS, type MachineOfferDto, type MachineOfferLineDto } from "@motorops/shared";
import type { Messages } from "next-intl";
import type { Field } from "@/components/create-form";
import { addDays } from "@/lib/format";

type T = (key: keyof Messages["offers"], values?: Record<string, string>) => string;
type Enum = (value: string) => string;

/** A machine in the offer with its operation and price. `model` false: it is already known which one (the catalogue sheet). */
export const offerLineFields = (t: T, e: Enum, l?: MachineOfferLineDto, model = true): Field[] => [
  ...(model ? [{ name: "modelId", label: t("model"), type: "picker" as const, picker: "catalogModel" as const, required: true, wide: true, defaultValue: l?.modelId ?? "", pickerLabel: l?.model }] : []),
  { name: "type", label: t("type"), type: "select", required: true, defaultValue: l?.type ?? "SALE", options: CONTRACT_TYPES.map((v) => ({ value: v, label: e(`contractType.${v}`) })) },
  { name: "quantity", label: t("quantity"), inputMode: "numeric", required: true, defaultValue: String(l?.quantity ?? 1) },
  { name: "amount", label: t("amount"), hint: t("amountHint"), inputMode: "decimal", required: true, defaultValue: l?.amount ?? "" },
  {
    name: "billingPeriod",
    label: t("billingPeriod"),
    hint: t("billingPeriodHint"),
    type: "select",
    defaultValue: l && l.billingPeriod !== "ONE_OFF" ? l.billingPeriod : "MONTH",
    options: BILLING_PERIODS.filter((p) => p !== "ONE_OFF").map((p) => ({ value: p, label: e(`billingPeriod.${p}`) })),
  },
  { name: "months", label: t("months"), hint: t("monthsHint"), inputMode: "numeric", defaultValue: l?.months?.toString() ?? "" },
  { name: "includesMaintenance", label: t("maintenance"), type: "select", defaultValue: String(l?.includesMaintenance ?? false), options: [{ value: "false", label: t("no") }, { value: "true", label: t("yes") }] },
  { name: "details", label: t("details"), hint: t("detailsHint"), type: "textarea", wide: true, defaultValue: l?.details ?? "" },
];

/** Customer, validity and terms. `customer` false: it is already known who (the customer's page). */
export const offerFields = (t: T, today: string, o?: MachineOfferDto, customer = true): Field[] => [
  ...(customer ? [{ name: "customerId", label: t("customer"), type: "picker" as const, picker: "customer" as const, required: true, wide: true, defaultValue: o?.customerId ?? "", pickerLabel: o?.customerName }] : []),
  { name: "validUntil", label: t("validUntil"), type: "date", required: true, defaultValue: o?.validUntil ?? addDays(today, MACHINE_OFFER_DAYS) },
  { name: "notes", label: t("notes"), hint: t("notesHint"), type: "textarea", wide: true, defaultValue: o?.notes ?? "" },
];

/** A new offer is created with its first machine. */
export const newOfferFields = (t: T, e: Enum, today: string, known: { customer?: boolean; model?: boolean } = {}): Field[] => {
  const [customer, ...rest] = offerFields(t, today, undefined, !known.customer);
  return known.customer ? [...offerLineFields(t, e, undefined, !known.model), customer, ...rest] : [customer, ...offerLineFields(t, e, undefined, !known.model), ...rest];
};
