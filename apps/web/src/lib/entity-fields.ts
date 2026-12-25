import { vehicleTag,
  COURTESY_VEHICLE_STATUSES,
  FUEL_TYPES,
  PRIORITIES,
  type AppointmentDto,
  type BookingRequestDto,
  type CalendarEventDto,
  type CourtesyVehicleDto,
  type CustomerDto,
  type DeliveryNoteSummaryDto,
  type EmployeeDto,
  type JobTemplateDto,
  type JobTemplateSummaryDto,
  type ProductDto,
  type PurchaseOrderSummaryDto,
  type SupplierInvoiceDto,
  type SupplierInvoiceSummaryDto,
  type VehicleDto,
  type WorkOrderSummaryDto,
} from "@motorops/shared";
import type { Messages } from "next-intl";
import type { Field } from "@/components/create-form";
import { toLocalInput } from "@/lib/format";

/**
 * Fields for creating and editing each entity: the same in the list, in each row's menu and on the record page.
 * Without a record they are the creation ones; with it, the editing ones (with its values).
 */
type Text<M> = { [P in keyof M]: M[P] extends string ? P : never }[keyof M];
type T<K extends keyof Messages> = (key: Text<Messages[K]>) => string;
type Enum = (value: string) => string;

export const customerFields = (t: T<"customers">, c?: CustomerDto): Field[] => [
  { name: "name", label: t("name"), required: true, defaultValue: c?.name },
  { name: "taxId", label: t("taxId"), defaultValue: c?.taxId ?? "" },
  { name: "email", label: t("email"), type: "email", defaultValue: c?.email ?? "" },
  { name: "phone", label: t("phone"), type: "tel", defaultValue: c?.phone ?? "" },
  { name: "billingAddress", label: t("billingAddress"), type: "textarea", defaultValue: c?.billingAddress ?? "" },
];

/** `customer`: false on the customer's page, which already sets it. */
/** A machine is identified by its serial number, counts hours and takes no MOT. When creating, its `kind` goes in `extra`. */
export const vehicleFields = (t: T<"vehicles">, v?: VehicleDto, customer = true, machine = v?.kind === "MACHINE"): Field[] => [
  ...(customer
    ? [
        {
          name: "customerId",
          label: t("customer"),
          type: "picker" as const,
          picker: "customer" as const,
          hint: v ? undefined : t("noCustomerOption"),
          defaultValue: v?.customerId ?? "",
          pickerLabel: v?.customerName ?? undefined,
        },
      ]
    : []),
  ...(machine
    ? [
        { name: "vin", label: t("serial"), hint: t("serialHint"), defaultValue: v?.vin ?? "" },
        { name: "plate", label: t("plate"), hint: t("machinePlateHint"), defaultValue: v?.plate ?? "" },
      ]
    : [
        { name: "plate", label: t("plate"), hint: t("plateHint"), defaultValue: v?.plate ?? "" },
        { name: "vin", label: t("vin"), hint: t("vinHint"), defaultValue: v?.vin ?? "" },
      ]),
  { name: "make", label: t("make"), required: true, defaultValue: v?.make },
  { name: "model", label: t("model"), required: true, defaultValue: v?.model },
  { name: "year", label: t("year"), type: "number", inputMode: "numeric", defaultValue: v?.year?.toString() ?? "" },
  { name: "odometer", label: machine ? t("hours") : t("odometer"), type: "number", inputMode: "numeric", defaultValue: v?.odometer?.toString() ?? "" },
  ...(machine ? [] : [{ name: "itvDueDate", label: t("itvDueDate"), type: "date" as const, hint: t("dueHint"), defaultValue: v?.itvDueDate ?? "" }]),
  { name: "nextServiceDate", label: t("nextServiceDate"), type: "date", hint: t("dueHint"), defaultValue: v?.nextServiceDate ?? "" },
];

export const employeeFields = (t: T<"employees">, e?: EmployeeDto): Field[] => [
  { name: "code", label: t("code"), required: true, hint: t("codeHint"), defaultValue: e?.code },
  { name: "name", label: t("name"), required: true, defaultValue: e?.name },
  // null: the role does not see wage costs.
  ...(e?.hourlyCost === null ? [] : [{ name: "hourlyCost", label: t("hourlyCost"), required: true, inputMode: "decimal" as const, hint: t("hourlyCostHint"), defaultValue: e?.hourlyCost }]),
];

export const jobTemplateFields = (t: T<"jobTemplates">, j?: JobTemplateSummaryDto): Field[] => [
  { name: "name", label: t("name"), required: true, hint: t("nameHint"), defaultValue: j?.name },
  { name: "description", label: t("description"), type: "textarea", hint: t("descriptionHint"), defaultValue: j?.description ?? "" },
];

export const jobTemplateTaskFields = (t: T<"jobTemplates">, x?: JobTemplateDto["tasks"][number]): Field[] => [
  { name: "description", label: t("task"), required: true, hint: t("taskHint"), defaultValue: x?.description },
  { name: "estimatedMinutes", label: t("minutes"), type: "number", inputMode: "numeric", required: true, defaultValue: x?.estimatedMinutes.toString() },
];

export const jobTemplatePartFields = (t: T<"jobTemplates">, x?: JobTemplateDto["parts"][number]): Field[] => [
  { name: "productId", label: t("part"), type: "picker", picker: "product", required: true, defaultValue: x?.productId ?? "", pickerLabel: x && `${x.sku} · ${x.name}` },
  { name: "quantity", label: t("quantity"), inputMode: "decimal", required: true, defaultValue: x?.quantity ?? "1" },
];

export const productFields = (t: T<"inventory">, p?: ProductDto): Field[] => [
  { name: "sku", label: t("sku"), required: true, hint: t("skuHint"), defaultValue: p?.sku },
  { name: "name", label: t("description"), required: true, defaultValue: p?.name },
  { name: "manufacturerRef", label: t("manufacturerRef"), defaultValue: p?.manufacturerRef ?? "" },
  { name: "category", label: t("category"), defaultValue: p?.category ?? "" },
  { name: "unit", label: t("unit"), required: true, hint: t("unitHint"), defaultValue: p?.unit ?? "ud" },
  { name: "brand", label: t("brand"), defaultValue: p?.brand ?? "" },
  { name: "model", label: t("model"), defaultValue: p?.model ?? "" },
  { name: "supplierId", label: t("supplier"), type: "picker", picker: "supplier", defaultValue: p?.supplierId ?? "", pickerLabel: p?.supplierName ?? undefined },
  { name: "barcode", label: t("barcode"), defaultValue: p?.barcode ?? "", scan: true },
  { name: "costPrice", label: t("costPrice"), inputMode: "decimal", hint: t("costHint"), defaultValue: p?.costPrice ?? "" },
  { name: "sellPrice", label: t("sellPrice"), required: true, inputMode: "decimal", defaultValue: p?.sellPrice },
  { name: "minStock", label: t("minStock"), required: true, inputMode: "decimal", hint: t("minStockHint"), defaultValue: p?.minStock ?? "0" },
];

/** `vehicle`: false when opened from the vehicle's page. The diagnosis only exists when editing. */
export const workOrderFields = (t: T<"workOrders">, priority: Enum, timeZone: string, w?: WorkOrderSummaryDto, vehicle = true, kind = w?.vehicleKind): Field[] => [
  ...(vehicle
    ? [
        {
          name: "vehicleId",
          label: t("vehicle"),
          type: "picker" as const,
          picker: "vehicle" as const,
          required: true,
          hint: w ? t("vehicleHint") : undefined,
          defaultValue: w?.vehicleId ?? "",
          pickerLabel: w && `${vehicleTag(w)} · ${w.vehicleLabel}`,
        },
      ]
    : []),
  { name: "complaint", label: t("complaint"), type: "textarea", required: true, defaultValue: w?.complaint },
  ...(w ? [{ name: "diagnosis", label: t("diagnosis"), type: "textarea" as const, defaultValue: w.diagnosis ?? "" }] : []),
  { name: "promisedAt", label: t("promisedAt"), type: "datetime-local", hint: t("promisedHint"), defaultValue: w?.promisedAt ? toLocalInput(w.promisedAt, timeZone) : "" },
  { name: "odometerIn", label: kind === "MACHINE" ? t("hoursIn") : t("odometerIn"), hint: kind ? undefined : t("odometerInHint"), type: "number", inputMode: "numeric", defaultValue: w?.odometerIn?.toString() ?? "" },
  { name: "priority", label: t("priority"), type: "select", defaultValue: w?.priority ?? "NORMAL", options: PRIORITIES.map((p) => ({ value: p, label: priority(p) })) },
];

export const appointmentFields = (t: T<"agenda">, timeZone: string, a?: AppointmentDto, vehicle = true): Field[] => [
  ...(a || !vehicle ? [] : [{ name: "vehicleId", label: t("vehicle"), type: "picker" as const, picker: "vehicle" as const, required: true }]),
  { name: "startAt", label: t("start"), type: "datetime-local", required: true, defaultValue: a && toLocalInput(a.startAt, timeZone) },
  { name: "endAt", label: t("end"), type: "datetime-local", required: true, defaultValue: a && toLocalInput(a.endAt, timeZone) },
  { name: "reason", label: t("reason"), required: true, defaultValue: a?.reason },
  { name: "liftId", label: t("lift"), type: "picker", picker: "lift", defaultValue: a?.liftId ?? "", pickerLabel: a?.liftName ?? undefined },
  { name: "employeeId", label: t("mechanic"), type: "picker", picker: "agendaEmployee", defaultValue: a?.employeeId ?? "", pickerLabel: a?.employeeName ?? undefined },
  { name: "description", label: t("description"), type: "textarea", defaultValue: a?.description ?? "" },
  googleField(t, a?.googleSync),
];

/** Confirming an appointment requested online: what the customer asked for, which the front desk can change. */
export const bookingFields = (agenda: T<"agenda">, t: T<"bookingRequests">, timeZone: string, r: BookingRequestDto): Field[] => [
  { name: "startAt", label: agenda("start"), type: "datetime-local", required: true, defaultValue: toLocalInput(r.startAt, timeZone) },
  { name: "endAt", label: agenda("end"), type: "datetime-local", required: true, defaultValue: toLocalInput(r.endAt, timeZone) },
  { name: "reason", label: agenda("reason"), required: true, defaultValue: r.reason.replace(/\s*\n\s*/g, " ") },
  // A vehicle with an owner keeps its own.
  ...(r.vehicle?.customerId
    ? []
    : [{ name: "customerId", label: agenda("customer"), type: "picker" as const, picker: "customer" as const, hint: t("customerHint"), defaultValue: r.matchingCustomer?.id ?? "", pickerLabel: r.matchingCustomer?.name }]),
  { name: "liftId", label: agenda("lift"), type: "picker", picker: "lift", hint: t("liftHint"), defaultValue: r.freeLift?.id ?? "", pickerLabel: r.freeLift?.name },
  { name: "employeeId", label: agenda("mechanic"), type: "picker", picker: "agendaEmployee", defaultValue: "" },
];

/** `day`: day on screen, to propose it in the form. */
export const eventFields = (t: T<"agenda">, timeZone: string, day: string, e?: CalendarEventDto): Field[] => [
  { name: "title", label: t("eventTitle"), required: true, defaultValue: e?.title },
  { name: "startAt", label: t("start"), type: "datetime-local", required: true, defaultValue: e ? toLocalInput(e.startAt, timeZone) : `${day}T09:00` },
  { name: "durationMinutes", label: t("duration"), type: "number", inputMode: "numeric", required: true, defaultValue: String(e?.durationMinutes ?? 60) },
  { name: "location", label: t("location"), defaultValue: e?.location ?? "" },
  { name: "description", label: t("description"), type: "textarea", defaultValue: e?.description ?? "" },
  googleField(t, e?.googleSync),
];

export const googleField = (t: T<"agenda">, value = true): Field => ({
  name: "googleSync",
  label: t("google"),
  type: "select",
  hint: t("googleHint"),
  defaultValue: String(value),
  options: [
    { value: "true", label: t("googleYes") },
    { value: "false", label: t("googleNo") },
  ],
});

export const courtesyVehicleFields = (t: T<"courtesy">, fuel: Enum, status: Enum, v?: CourtesyVehicleDto): Field[] => [
  { name: "plate", label: t("plate"), required: true, defaultValue: v?.plate },
  { name: "make", label: t("make"), required: true, defaultValue: v?.make },
  { name: "model", label: t("model"), required: true, defaultValue: v?.model },
  { name: "year", label: t("year"), type: "number", inputMode: "numeric", defaultValue: v?.year?.toString() ?? "" },
  { name: "fuelType", label: t("fuelType"), type: "select", defaultValue: v?.fuelType ?? "", options: [{ value: "", label: "—" }, ...FUEL_TYPES.map((f) => ({ value: f, label: fuel(f) }))] },
  { name: "odometer", label: t("odometer"), type: "number", inputMode: "numeric", required: true, defaultValue: String(v?.odometer ?? 0) },
  { name: "vin", label: t("vin"), hint: t("vinHint"), defaultValue: v?.vin ?? "" },
  {
    name: "status",
    label: t("status"),
    type: "select",
    required: true,
    hint: v?.currentLoan ? t("statusOnLoanHint") : undefined,
    defaultValue: v?.status ?? "ACTIVE",
    options: COURTESY_VEHICLE_STATUSES.map((s) => ({ value: s, label: status(s) })),
  },
  { name: "notes", label: t("notes"), type: "textarea", defaultValue: v?.notes ?? "" },
];

/** Editing a delivery note: only the paper's data; the lines are already stock. */
export const deliveryNoteEditFields = (t: T<"deliveryNotes">, n: DeliveryNoteSummaryDto): Field[] => [
  { name: "reference", label: t(n.returnOf ? "returnReference" : "reference"), hint: t(n.returnOf ? "returnReferenceHint" : "referenceHint"), defaultValue: n.reference ?? "" },
  { name: "receivedOn", label: t(n.returnOf ? "returnedOn" : "receivedOn"), type: "date", required: true, defaultValue: n.receivedOn },
  { name: "notes", label: t(n.returnOf ? "returnReason" : "notes"), type: "textarea", defaultValue: n.notes ?? "" },
];

export const supplierInvoiceFields = (t: T<"supplierInvoices">, today: string, i?: SupplierInvoiceSummaryDto): Field[] => [
  ...(i ? [] : [{ name: "supplierId", label: t("supplier"), type: "picker" as const, picker: "supplier" as const, required: true }]),
  { name: "number", label: t("numberLabel"), required: true, defaultValue: i?.number },
  { name: "issueDate", label: t("issueDateLabel"), type: "date", required: true, defaultValue: i?.issueDate ?? today },
  { name: "dueDate", label: t("dueDate"), hint: t("dueDateHint"), type: "date", defaultValue: i?.dueDate ?? "" },
  { name: "notes", label: t("notes"), type: "textarea", defaultValue: i?.notes ?? "" },
];

export const supplierInvoiceLineFields = (t: T<"supplierInvoices">, l?: SupplierInvoiceDto["lines"][number]): Field[] => [
  { name: "concept", label: t("concept"), required: true, defaultValue: l?.concept },
  { name: "base", label: t("base"), hint: t("baseHint"), required: true, inputMode: "decimal", defaultValue: l?.base },
  { name: "taxRate", label: t("taxRate"), required: true, inputMode: "decimal", defaultValue: l?.taxRate ?? "21" },
  { name: "tax", label: t("tax"), hint: t("taxHint"), inputMode: "decimal", defaultValue: l?.tax ?? "" },
];

export const purchaseOrderFields = (t: T<"purchases">, timeZone: string, o?: PurchaseOrderSummaryDto): Field[] => [
  { name: "supplierId", label: t("supplier"), type: "picker", picker: "supplier", required: true, defaultValue: o?.supplierId ?? "", pickerLabel: o?.supplierName },
  { name: "expectedAt", label: t("expectedAt"), type: "datetime-local", defaultValue: o?.expectedAt ? toLocalInput(o.expectedAt, timeZone) : "" },
  { name: "notes", label: t("notes"), type: "textarea", defaultValue: o?.notes ?? "" },
];
