import {
  BILLING_PERIODS,
  CONTRACT_TYPES,
  INTERVENTION_KINDS,
  INTERVENTION_PLACES,
  MACHINE_CATEGORIES,
  POWER_SOURCES,
  type ContractDto,
  type InterventionDto,
  type MachineWhereabouts,
  type MachineDto,
} from "@motorops/shared";
import type { Messages } from "next-intl";
import { getTranslations } from "next-intl/server";
import type { Field } from "@/components/create-form";

type T<K extends keyof Messages> = (key: keyof Messages[K], values?: Record<string, string>) => string;
/** Translations of the fleet enums (`enums.machineCategory`, `enums.powerSource`…), by value. */
export type FleetEnums = Record<"category" | "power" | "type" | "period", (value: string) => string>;

/** Fields for creating and editing a machine. The cost only appears if the role can see it. */
export const machineFields = (t: T<"fleetFields">, e: FleetEnums, opts: { showCost: boolean }, m?: MachineDto): Field[] => [
  { name: "code", label: t("code"), hint: t("codeHint"), required: true, defaultValue: m?.code },
  {
    name: "category",
    label: t("category"),
    type: "select",
    required: true,
    defaultValue: m?.category,
    options: MACHINE_CATEGORIES.map((c) => ({ value: c, label: e.category(c) })),
  },
  { name: "make", label: t("make"), required: true, defaultValue: m?.make },
  { name: "model", label: t("model"), required: true, defaultValue: m?.model },
  { name: "serialNumber", label: t("serialNumber"), defaultValue: m?.serialNumber ?? "" },
  { name: "year", label: t("year"), inputMode: "numeric", defaultValue: m?.year?.toString() ?? "" },
  {
    name: "powerSource",
    label: t("powerSource"),
    type: "select",
    defaultValue: m?.powerSource ?? "",
    options: [{ value: "", label: t("noPowerSource") }, ...POWER_SOURCES.map((p) => ({ value: p, label: e.power(p) }))],
  },
  { name: "capacityKg", label: t("capacityKg"), inputMode: "numeric", defaultValue: m?.capacityKg?.toString() ?? "" },
  { name: "hourMeter", label: t("hourMeter"), inputMode: "numeric", defaultValue: m?.hourMeter?.toString() ?? "" },
  { name: "acquisitionDate", label: t("acquisitionDate"), type: "date", defaultValue: m?.acquisitionDate ?? "" },
  ...(opts.showCost ? [{ name: "acquisitionCost", label: t("acquisitionCost"), inputMode: "decimal" as const, defaultValue: m?.acquisitionCost ?? "" }] : []),
  { name: "dailyRate", label: t("dailyRate"), inputMode: "decimal", defaultValue: m?.dailyRate ?? "" },
  { name: "monthlyRate", label: t("monthlyRate"), inputMode: "decimal", defaultValue: m?.monthlyRate ?? "" },
  { name: "notes", label: t("notes"), type: "textarea", wide: true, defaultValue: m?.notes ?? "" },
];

/** New contract: from the machine's page or, with `machine` null, from the list (the machine is chosen). Every field; the schema flags whatever does not fit the type. */
export const newContractFields = (t: T<"fleetFields">, e: FleetEnums, machine: MachineDto | null, today: string): Field[] => [
  ...(machine ? [] : [{ name: "machineId", label: t("machine"), type: "picker" as const, picker: "machine" as const, required: true }]),
  { name: "customerId", label: t("customer"), type: "picker", picker: "customer", required: true },
  { name: "type", label: t("type"), type: "select", required: true, defaultValue: "RENTAL", options: CONTRACT_TYPES.map((c) => ({ value: c, label: e.type(c) })) },
  {
    name: "billingPeriod",
    label: t("billingPeriod"),
    hint: t("billingPeriodHint"),
    type: "select",
    defaultValue: "DAY",
    options: BILLING_PERIODS.filter((p) => p !== "ONE_OFF").map((p) => ({ value: p, label: e.period(p) })),
  },
  { name: "startDate", label: t("startDate"), type: "date", required: true, defaultValue: today },
  { name: "endDate", label: t("endDate"), hint: t("endDateHint"), type: "date" },
  { name: "amount", label: t("amount"), hint: t("amountHint"), inputMode: "decimal", required: true, defaultValue: machine?.dailyRate ?? "" },
  { name: "deposit", label: t("deposit"), inputMode: "decimal" },
  { name: "residualValue", label: t("residualValue"), hint: t("residualValueHint"), inputMode: "decimal" },
  { name: "financeCompany", label: t("financeCompany") },
  { name: "includesMaintenance", label: t("includesMaintenance"), type: "select", defaultValue: "false", options: [{ value: "false", label: t("no") }, { value: "true", label: t("yes") }] },
  { name: "billingFrom", label: t("billingFrom"), hint: t("billingFromHint"), type: "date" },
  { name: "notes", label: t("notes"), type: "textarea", wide: true },
];

/** Editing: as a draft, what was agreed (by type); active, only the end, since when it is invoiced and the notes. */
export function editContractFields(t: T<"fleetFields">, e: FleetEnums, c: ContractDto): Field[] {
  const endDate: Field = { name: "endDate", label: t("endDate"), hint: t("endDateHint"), type: "date", defaultValue: c.endDate ?? "" };
  const billingFrom: Field = { name: "billingFrom", label: t("billingFrom"), hint: t("billingFromHint"), type: "date", defaultValue: c.billingFrom ?? "" };
  const notes: Field = { name: "notes", label: t("notes"), type: "textarea", wide: true, defaultValue: c.notes ?? "" };
  if (c.status === "ACTIVE") return c.type === "SALE" ? [notes] : [endDate, billingFrom, notes];
  return [
    { name: "customerId", label: t("customer"), type: "picker", picker: "customer", required: true, defaultValue: c.customerId, pickerLabel: c.customerName },
    ...(c.type === "RENTAL"
      ? [{ name: "billingPeriod", label: t("billingPeriod"), type: "select" as const, defaultValue: c.billingPeriod, options: BILLING_PERIODS.filter((p) => p !== "ONE_OFF").map((p) => ({ value: p, label: e.period(p) })) }]
      : []),
    { name: "startDate", label: t("startDate"), type: "date", required: true, defaultValue: c.startDate },
    ...(c.type === "SALE" ? [] : [endDate]),
    { name: "amount", label: t("amount"), inputMode: "decimal", required: true, defaultValue: c.amount },
    { name: "deposit", label: t("deposit"), inputMode: "decimal", defaultValue: c.deposit ?? "" },
    ...(c.type === "LEASING" ? [{ name: "residualValue", label: t("residualValue"), inputMode: "decimal" as const, defaultValue: c.residualValue ?? "" }] : []),
    ...(c.type === "RENTING" || c.type === "LEASING" ? [{ name: "financeCompany", label: t("financeCompany"), defaultValue: c.financeCompany ?? "" }] : []),
    {
      name: "includesMaintenance",
      label: t("includesMaintenance"),
      type: "select",
      defaultValue: String(c.includesMaintenance),
      options: [{ value: "false", label: t("no") }, { value: "true", label: t("yes") }],
    },
    billingFrom,
    notes,
  ];
}

/** The enum translators the fields need, from a Server Component. */
export async function fleetEnums(): Promise<FleetEnums> {
  const t = (await getTranslations("enums")) as unknown as (key: string) => string;
  return {
    category: (v) => t(`machineCategory.${v}`),
    power: (v) => t(`powerSource.${v}`),
    type: (v) => t(`contractType.${v}`),
    period: (v) => t(`billingPeriod.${v}`),
  };
}

/** Creating and editing a machine's repair or maintenance. */
export const interventionFields = (
  t: T<"interventions">,
  e: { kind: (v: string) => string; place: (v: string) => string },
  opts: { showCost: boolean; creating: boolean },
  i?: InterventionDto,
): Field[] => [
  ...(opts.creating
    ? [
        {
          name: "kind",
          label: t("kind"),
          type: "select" as const,
          required: true,
          defaultValue: "REPAIR",
          options: INTERVENTION_KINDS.map((k) => ({ value: k, label: e.kind(k) })),
        },
      ]
    : []),
  { name: "fault", label: t("fault"), type: "textarea", required: true, defaultValue: i?.fault },
  {
    name: "place",
    label: t("place"),
    type: "select",
    required: true,
    defaultValue: i?.place ?? "WORKSHOP",
    options: INTERVENTION_PLACES.map((p) => ({ value: p, label: e.place(p) })),
  },
  { name: "placeDetail", label: t("placeDetail"), hint: t("placeDetailHint"), defaultValue: i?.placeDetail ?? "" },
  { name: "customerId", label: t("customer"), type: "picker", picker: "customer", hint: opts.creating ? t("customerHint") : undefined, defaultValue: i?.customerId ?? "", pickerLabel: i?.customerName ?? undefined },
  { name: "plannedFor", label: t("plannedFor"), type: "date", defaultValue: i?.plannedFor ?? "" },
  ...((i?.kind ?? "MAINTENANCE") === "MAINTENANCE" ? [{ name: "dueHours", label: t("dueHours"), hint: t("dueHoursHint"), inputMode: "numeric" as const, defaultValue: i?.dueHours?.toString() ?? "" }] : []),
  { name: "reportedById", label: t("reportedBy"), type: "picker", picker: "employee", defaultValue: i?.reportedById ?? "", pickerLabel: i?.reportedById ? (i.reportedByName ?? undefined) : undefined },
  { name: "reportedByName", label: t("reportedByName"), hint: t("reportedByNameHint"), defaultValue: i?.reportedById ? "" : (i?.reportedByName ?? "") },
  ...(opts.creating ? [{ name: "technicianIds", label: t("technician"), type: "picker" as const, picker: "employee" as const }] : []),
  { name: "hourMeter", label: t("hourMeter"), inputMode: "numeric", defaultValue: i?.hourMeter?.toString() ?? "" },
  { name: "minutes", label: t("minutes"), inputMode: "numeric", defaultValue: i?.minutes?.toString() ?? "" },
  ...(opts.showCost ? [{ name: "externalCost", label: t("externalCost"), hint: t("externalCostHint"), inputMode: "decimal" as const, defaultValue: i?.externalCost ?? "" }] : []),
  ...((i?.kind ?? "MAINTENANCE") === "MAINTENANCE"
    ? [
        { name: "nextDueOn", label: t("nextDueOn"), hint: t("nextDueOnHint"), type: "date" as const, defaultValue: i?.nextDueOn ?? "" },
        { name: "nextDueHours", label: t("nextDueHours"), inputMode: "numeric" as const, defaultValue: i?.nextDueHours?.toString() ?? "" },
      ]
    : []),
  { name: "notes", label: t("notes"), type: "textarea", defaultValue: i?.notes ?? "" },
];

/** Closing: the day, the work done, the hour meter and, for a maintenance, when the next one is due. */
export const completeInterventionFields = (t: T<"interventions">, i: InterventionDto, today: string): Field[] => [
  { name: "completedOn", label: t("completedOn"), type: "date", required: true, defaultValue: today },
  { name: "work", label: t("work"), type: "textarea", defaultValue: i.work ?? "" },
  { name: "minutes", label: t("minutes"), inputMode: "numeric", defaultValue: i.minutes?.toString() ?? "" },
  { name: "hourMeter", label: t("hourMeter"), inputMode: "numeric", defaultValue: i.hourMeter?.toString() ?? "" },
  ...(i.kind === "MAINTENANCE"
    ? [
        { name: "nextDueOn", label: t("nextDueOn"), hint: t("nextDueOnHint"), type: "date" as const, defaultValue: i.nextDueOn ?? "" },
        { name: "nextDueHours", label: t("nextDueHours"), inputMode: "numeric" as const, defaultValue: i.nextDueHours?.toString() ?? "" },
      ]
    : []),
];

/** Where the machine is, as text (the list; the record page links to the customer). */
export const whereText = (w: MachineWhereabouts, t: T<"interventions">): string =>
  w.kind === "CUSTOMER"
    ? t("whereCustomer", { customer: w.customerName, code: w.contractCode } as never)
    : w.kind === "WORKSHOP"
      ? t("whereWorkshop")
      : w.kind === "FIELD"
        ? t("whereField", { detail: w.detail ?? "" } as never)
        : w.kind === "SOLD"
          ? t("whereSold")
          : w.kind === "RETIRED"
            ? t("whereRetired")
            : t("whereWarehouse");
