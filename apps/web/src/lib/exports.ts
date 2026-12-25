import "server-only";
import { vehicleTag,
  csvNumber, formatDuration, overlapMs, type AttendanceDto, type CatalogModelDto, type ContractDto, type CsvCell, type CustomerDto, type DeliveryNoteSummaryDto, type EmployeeDto, type InvoiceSummaryDto, type JobTemplateSummaryDto,
  type MachineDto, type MachineOfferSummaryDto, type ProductDto, type PurchaseOrderSummaryDto, type SupplierDto, type SupplierInvoiceSummaryDto, type UninvoicedJobDto, type VehicleDto, type WorkOrderSummaryDto,
} from "@motorops/shared";
import type { AbsenceDto } from "@motorops/shared";
import type { useTranslations } from "next-intl";
import { formatDate, formatDateTime, formatDay } from "@/lib/format";

/** Translations, workshop time zone and dates already resolved for the columns. */
export interface ExportContext {
  t: ReturnType<typeof useTranslations<never>>;
  timeZone: string;
}
type Value = CsvCell | { number: string };
type Column<T> = [header: string, value: (row: T, c: ExportContext) => Value];
interface ExportDef {
  /** The API's list; the filters arrive with its own names and it validates them. */
  endpoint: string;
  /** Key in `titles`, for the file name. */
  title: string;
  columns: Column<never>[];
}
const define = <T>(endpoint: string, title: string, columns: Column<T>[]): ExportDef => ({ endpoint, title, columns: columns as unknown as Column<never>[] });

const yesNo = (value: boolean, { t }: ExportContext) => t(value ? "employees.yes" : "employees.no");
const day = (iso: string | null, { timeZone }: ExportContext) => iso && formatDate(iso, timeZone);
const calendarDay = (value: string | null) => value && formatDay(value.slice(0, 10));

/** Columns of each exportable list; the headers are keys of messages/*.json. */
export const EXPORTS = {
  customers: define<CustomerDto>("/customers", "customers", [
    ["customers.name", (r) => r.name],
    ["customers.taxId", (r) => r.taxId],
    ["customers.email", (r) => r.email],
    ["customers.phone", (r) => r.phone],
    ["customers.billingAddress", (r) => r.billingAddress],
    ["vehicles.title", (r) => r.vehicleCount],
  ]),
  vehicles: define<VehicleDto>("/vehicles", "vehicles", [
    ["vehicles.plate", (r) => r.plate],
    ["vehicles.make", (r) => r.make],
    ["vehicles.model", (r) => r.model],
    ["vehicles.year", (r) => r.year],
    ["vehicles.odometer", (r) => (r.kind === "MACHINE" ? null : r.odometer)],
    ["vehicles.hours", (r) => (r.kind === "MACHINE" ? r.odometer : null)],
    ["fields.serial", (r) => r.vin],
    ["vehicles.customer", (r) => r.customerName],
  ]),
  workOrders: define<WorkOrderSummaryDto>("/work-orders", "workOrders", [
    ["workOrdersTable.code", (r) => r.code],
    ["workOrdersTable.status", (r, { t }) => t(`enums.workOrderStatus.${r.status}` as never)],
    ["fields.tag", (r) => vehicleTag(r)],
    ["workOrdersTable.vehicle", (r) => r.vehicleLabel],
    ["workOrdersTable.customer", (r) => r.customerName],
    ["workOrdersTable.complaint", (r) => r.complaint],
    ["workOrders.diagnosis", (r) => r.diagnosis],
    ["workOrdersTable.priority", (r, { t }) => t(`enums.priority.${r.priority}` as never)],
    ["workOrders.odometerIn", (r) => (r.vehicleKind === "MACHINE" ? null : r.odometerIn)],
    ["workOrders.hoursIn", (r) => (r.vehicleKind === "MACHINE" ? r.odometerIn : null)],
    ["workOrdersTable.promisedAt", (r, c) => r.promisedAt && formatDateTime(r.promisedAt, c.timeZone)],
    ["workOrdersTable.team", (r) => r.team.join(", ")],
    ["workOrdersTable.holdReason", (r, { t }) => r.holdReason && t(`enums.holdReason.${r.holdReason}` as never)],
    ["workOrdersTable.openedAt", (r, c) => formatDateTime(r.openedAt, c.timeZone)],
    ["workOrder.closedAt", (r, c) => r.closedAt && formatDateTime(r.closedAt, c.timeZone)],
  ]),
  invoices: define<InvoiceSummaryDto>("/invoices", "invoices", [
    ["invoices.number", (r) => r.code],
    ["invoices.date", (r, c) => day(r.issuedAt, c)],
    ["export.dueDate", (r, c) => day(r.dueDate, c)],
    ["invoices.customer", (r) => r.customerName],
    ["customers.taxId", (r) => r.customerTaxId],
    ["invoices.workOrder", (r) => r.workOrderCode ?? r.installment?.contractCode],
    ["export.net", (r) => csvNumber(r.subtotal)],
    ["export.tax", (r) => csvNumber(r.taxTotal)],
    ["invoices.total", (r) => csvNumber(r.total)],
    ["export.paid", (r) => csvNumber(r.paid)],
    ["invoices.pending", (r) => csvNumber(r.status === "ISSUED" ? r.balance : null)],
    ["invoices.payment", (r, { t }) => r.paymentStatus && t(`enums.paymentStatus.${r.paymentStatus}` as never)],
  ]),
  uninvoiced: define<UninvoicedJobDto>("/invoices/uninvoiced", "uninvoiced", [
    ["workOrdersTable.code", (r) => r.code],
    ["workOrdersTable.customer", (r) => r.customerName],
    ["fields.tag", (r) => vehicleTag(r)],
    ["workOrdersTable.vehicle", (r) => r.vehicleLabel],
    ["uninvoiced.finishedAt", (r, c) => day(r.finishedAt, c)],
    ["uninvoiced.total", (r) => csvNumber(r.total)],
    ["uninvoiced.reason", (r) => r.noChargeReason],
  ]),
  products: define<ProductDto>("/products", "inventory", [
    ["inventory.sku", (r) => r.sku],
    ["inventory.product", (r) => r.name],
    ["inventory.brand", (r) => r.brand],
    ["inventory.model", (r) => r.model],
    ["inventory.manufacturerRef", (r) => r.manufacturerRef],
    ["inventory.barcode", (r) => r.barcode],
    ["inventory.category", (r) => r.category],
    ["inventory.supplier", (r) => r.supplierName],
    ["inventory.unit", (r) => r.unit],
    ["inventory.onHand", (r) => csvNumber(r.onHand)],
    ["inventory.reserved", (r) => csvNumber(r.reserved)],
    ["inventory.available", (r) => csvNumber(r.available)],
    ["inventory.minStock", (r) => csvNumber(r.minStock)],
    ["inventory.costPrice", (r) => csvNumber(r.costPrice)],
    ["inventory.avgCost", (r) => csvNumber(r.avgCost)],
    ["inventory.sellPriceShort", (r) => csvNumber(r.sellPrice)],
    ["export.active", (r, c) => yesNo(r.active, c)],
  ]),
  purchases: define<PurchaseOrderSummaryDto>("/purchase-orders", "purchases", [
    ["purchases.order", (r) => r.code],
    ["purchases.supplier", (r) => r.supplierName],
    ["purchases.status", (r, { t }) => t(`enums.purchaseOrderStatus.${r.status}` as never)],
    ["purchases.lines", (r) => r.lineCount],
    ["purchases.amountNet", (r) => csvNumber(r.total)],
    ["purchases.expectedAt", (r, c) => day(r.expectedAt, c)],
    ["purchases.createdAt", (r, c) => day(r.createdAt, c)],
    ["purchases.notes", (r) => r.notes],
  ]),
  deliveryNotes: define<DeliveryNoteSummaryDto>("/delivery-notes", "deliveryNotes", [
    ["deliveryNotes.code", (r) => r.code],
    ["deliveryNotes.reference", (r) => r.reference],
    ["deliveryNotes.supplier", (r) => r.supplierName],
    ["deliveryNotes.receivedOn", (r) => calendarDay(r.receivedOn)],
    ["deliveryNotes.lines", (r) => r.lineCount],
    ["deliveryNotes.amount", (r) => csvNumber(r.total)],
    ["deliveryNotes.invoice", (r) => r.invoice?.number],
  ]),
  supplierInvoices: define<SupplierInvoiceSummaryDto>("/supplier-invoices", "supplierInvoices", [
    ["supplierInvoices.number", (r) => r.number],
    ["supplierInvoices.supplier", (r) => r.supplierName],
    ["supplierInvoices.issueDate", (r) => calendarDay(r.issueDate)],
    ["supplierInvoices.dueDate", (r) => calendarDay(r.dueDate)],
    ["export.net", (r) => csvNumber(r.subtotal)],
    ["export.tax", (r) => csvNumber(r.taxTotal)],
    ["supplierInvoices.total", (r) => csvNumber(r.total)],
    ["supplierInvoices.balance", (r) => csvNumber(r.paymentStatus && r.balance)],
    ["supplierInvoices.status", (r, { t }) => t(`enums.supplierInvoiceStatus.${r.paymentStatus ?? "DRAFT"}` as never)],
  ]),
  suppliers: define<SupplierDto>("/suppliers", "suppliers", [
    ["suppliers.supplier", (r) => r.name],
    ["customers.taxId", (r) => r.taxId],
    ["suppliers.contact", (r) => r.contactName],
    ["suppliers.phone", (r) => r.phone],
    ["suppliers.email", (r) => r.email],
    ["export.leadTime", (r) => r.leadTimeDays],
    ["export.active", (r, c) => yesNo(r.active, c)],
  ]),
  jobTemplates: define<JobTemplateSummaryDto>("/job-templates", "jobTemplates", [
    ["jobTemplates.name", (r) => r.name],
    ["jobTemplates.description", (r) => r.description],
    ["jobTemplates.tasks", (r) => r.taskCount],
    ["jobTemplates.parts", (r) => r.partCount],
    ["jobTemplates.minutes", (r) => r.minutes],
    ["jobTemplates.price", (r) => csvNumber(r.price)],
  ]),
  employees: define<EmployeeDto>("/employees", "employees", [
    ["employees.code", (r) => r.code],
    ["employees.name", (r) => r.name],
    ["employees.costPerHour", (r) => csvNumber(r.hourlyCost)],
    ["export.active", (r, c) => yesNo(r.active, c)],
  ]),
  machines: define<MachineDto>("/fleet/machines", "fleet", [
    ["fleet.machine", (r) => r.code],
    ["fleet.category", (r, { t }) => t(`enums.machineCategory.${r.category}` as never)],
    ["vehicles.make", (r) => r.make],
    ["vehicles.model", (r) => r.model],
    ["fleet.serialNumber", (r) => r.serialNumber],
    ["fleet.year", (r) => r.year],
    ["fleet.hourMeter", (r) => r.hourMeter],
    ["fleet.status", (r, { t }) => t(`enums.machineStatus.${r.status}` as never)],
    ["fleet.currentContract", (r) => r.currentContract?.code],
    ["fleetContracts.customer", (r) => r.currentContract?.customerName],
    ["export.nextService", (r) => calendarDay(r.nextService?.plannedFor ?? null)],
    ["export.nextServiceHours", (r) => r.nextService?.dueHours],
  ]),
  catalog: define<CatalogModelDto>("/catalog/models", "catalog", [
    ["catalog.brand", (r) => r.brand],
    ["catalog.series", (r) => r.series],
    ["catalog.model", (r) => r.model],
    ["catalog.type", (r, { t }) => t(`enums.catalogType.${r.type}` as never)],
    ["catalog.power", (r, { t }) => r.power && t(`enums.powerSource.${r.power}` as never)],
    ["catalog.environment", (r, { t }) => r.environment && t(`enums.catalogEnvironment.${r.environment}` as never)],
    ["catalog.capacityKg", (r) => r.capacityKg],
    ["catalog.maxLiftMm", (r) => r.maxLiftMm],
    ["catalog.aisleMm", (r) => r.aisleMm],
    ["catalog.widthMm", (r) => r.widthMm],
    ["catalog.weightKg", (r) => r.weightKg],
    ["catalog.notes", (r, { t }) => r.notes.map((n) => `${t(`enums.catalogNoteKind.${n.kind}` as never)}: ${n.text}`).join(" | ")],
    ["catalog.sourceName", (r) => r.sourceName],
    ["catalog.sourceUrl", (r) => r.sourceUrl],
  ]),
  offers: define<MachineOfferSummaryDto>("/machine-offers", "offers", [
    ["offers.offer", (r) => r.code],
    ["offers.customer", (r) => r.customerName],
    ["offers.machines", (r) => r.machines.join(" | ")],
    ["offers.status", (r, { t }) => t(`enums.machineOfferStatus.${r.status}` as never)],
    ["offers.validUntil", (r) => calendarDay(r.validUntil)],
    ["offers.nextContact", (r) => calendarDay(r.nextContactOn)],
    ["offers.createdByShort", (r) => r.createdByName],
  ]),
  contracts: define<ContractDto>("/fleet/contracts", "fleetContracts", [
    ["fleetContracts.contract", (r) => r.code],
    ["fleetContracts.type", (r, { t }) => t(`enums.contractType.${r.type}` as never)],
    ["fleetContracts.status", (r, { t }) => t(`enums.contractStatus.${r.status}` as never)],
    ["fleetContracts.machine", (r) => `${r.machineCode} ${r.machineLabel}`],
    ["fleetContracts.customer", (r) => r.customerName],
    ["export.start", (r) => calendarDay(r.startDate)],
    ["export.end", (r) => calendarDay(r.endDate)],
    ["fleetContracts.amount", (r) => csvNumber(r.amount)],
    ["export.period", (r, { t }) => t(`enums.billingPeriod.${r.billingPeriod}` as never)],
    ["fleetContracts.expectedTotal", (r) => csvNumber(r.expectedTotal)],
  ]),
  absences: define<AbsenceDto>("/time-off/absences", "timeOff", [
    ["timeOff.employee", (r) => r.employeeName],
    ["timeOff.kind", (r, { t }) => r.kind && t(`enums.absenceKind.${r.kind}` as never)],
    ["timeOff.firstDay", (r) => formatDay(r.startDate)],
    ["timeOff.lastDay", (r) => formatDay(r.endDate)],
    ["timeOff.status", (r, { t }) => t(`enums.absenceStatus.${r.status}` as never)],
    ["timeOff.note", (r) => r.note],
  ]),
  attendance: define<AttendanceDto>("/attendance", "times", [
    ["times.employee", (r) => r.employeeName],
    ["times.clockIn", (r, c) => formatDateTime(r.clockIn, c.timeZone)],
    ["times.clockOut", (r, c) => r.clockOut && formatDateTime(r.clockOut, c.timeZone)],
    ["export.breaks", (r) => formatDuration(breakMs(r))],
    // Hours with decimals, so that they can be added up.
    ["export.hours", (r) => csvNumber(r.clockOut && ((Date.parse(r.clockOut) - Date.parse(r.clockIn) - breakMs(r)) / 3_600_000).toFixed(2))],
    ["export.manual", (r, c) => yesNo(r.source === "MANUAL", c)],
  ]),
};
export type ExportList = keyof typeof EXPORTS;

const breakMs = (a: AttendanceDto) => a.breaks.reduce((sum, b) => sum + overlapMs(b.startAt, b.endAt ?? a.clockOut, a.clockIn, a.clockOut ?? new Date()), 0);

/** Download link: `query` is the same query the page requests its list with, so it exports what is on screen. */
export const exportHref = (list: ExportList, query: string | URLSearchParams) => `/exportar/${list}?${query}`;
