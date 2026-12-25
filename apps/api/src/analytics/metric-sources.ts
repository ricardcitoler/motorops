import { Prisma } from '@motorops/db';
import type { DatasetKey, METRICS } from '@motorops/shared';

/**
 * SQL translation of the `METRICS` catalogue (packages/shared). Everything is constant fragments: only catalogue keys,
 * already validated, and values as parameters come from outside. The main table is always `t`, and every join carries `organizationId`.
 */
export interface MetricSource {
  from: Prisma.Sql;
  where?: Prisma.Sql;
  /** Date it is counted by (`timestamp` in UTC); without it, it is a snapshot of the moment. */
  at?: Prisma.Sql;
  /** Work order rows: they are trimmed to the viewer's scope. */
  workOrders?: true;
  measures: Record<string, Prisma.Sql>;
  dimensions: Record<string, { key: Prisma.Sql; label?: Prisma.Sql }>;
}

/** Forces every measure and dimension in the catalogue to be translated (except the weekday, which comes from the date). */
type Sources = {
  [K in DatasetKey]: MetricSource & {
    measures: Record<keyof (typeof METRICS)[K]['measures'], Prisma.Sql>;
    dimensions: Record<Exclude<keyof (typeof METRICS)[K]['dimensions'], 'weekday'>, { key: Prisma.Sql; label?: Prisma.Sql }>;
  };
};

const { sql } = Prisma;
const rows = sql`count(*)`;
const customer = { key: sql`c.id::text`, label: sql`c.name` };
const employee = { key: sql`e.id::text`, label: sql`e.name` };
const supplier = { key: sql`s.id::text`, label: sql`s.name` };
const product = { key: sql`p.id::text`, label: sql`p.name` };
const vehicle = { key: sql`v.id::text`, label: sql`coalesce(v.plate, v.vin)` };
const category = { key: sql`trim(p.category)` };
const brand = { key: sql`upper(trim(p.brand))` };
const make = { key: sql`upper(trim(v.make))` };
/** What has been collected on an invoice. */
const paid = sql`coalesce((SELECT sum(p.amount) FROM "Payment" p WHERE p."organizationId" = t."organizationId" AND p."invoiceId" = t.id), 0)`;
/** What its issued credit note cancels (negative). */
const rectified = sql`coalesce((SELECT sum(r.total) FROM "Invoice" r WHERE r."organizationId" = t."organizationId" AND r."rectifiesId" = t.id AND r.status = 'ISSUED'), 0)`;
const joinCustomer = sql`LEFT JOIN "Customer" c ON c."organizationId" = t."organizationId" AND c.id = t."customerId"`;
const joinProduct = sql`JOIN "Product" p ON p."organizationId" = t."organizationId" AND p.id = t."productId"`;
const joinEmployee = sql`LEFT JOIN "Employee" e ON e."organizationId" = t."organizationId" AND e.id = t."employeeId"`;
/** From a row with `workOrderId` to its order, its vehicle and its customer. */
const viaWorkOrder = sql`
  JOIN "WorkOrder" w ON w."organizationId" = t."organizationId" AND w.id = t."workOrderId"
  JOIN "Vehicle" v ON v."organizationId" = w."organizationId" AND v.id = w."vehicleId"
  JOIN "Customer" c ON c."organizationId" = w."organizationId" AND c.id = w."customerId"`;
/** A sent quote whose validity has passed is expired (not stored, as in `quotes.service.ts`). */
const quoteStatus = sql`CASE WHEN t.status = 'SENT' AND t."validUntil" < now() AT TIME ZONE 'UTC' THEN 'EXPIRED' ELSE t.status::text END`;
const utcNow = sql`now() AT TIME ZONE 'UTC'`;
const workOrderRows = sql`"WorkOrder" t
  JOIN "Vehicle" v ON v."organizationId" = t."organizationId" AND v.id = t."vehicleId"
  JOIN "Customer" c ON c."organizationId" = t."organizationId" AND c.id = t."customerId"`;
const sessionMinutes = sql`extract(epoch FROM coalesce(t."endedAt", ${utcNow}) - t."startedAt") / 60`;

export const METRIC_SOURCES: Sources = {
  invoices: {
    from: sql`"Invoice" t ${joinCustomer}`,
    where: sql`t.status = 'ISSUED'`,
    at: sql`t."issuedAt"`,
    measures: {
      net: sql`sum(t.subtotal)`,
      total: sql`sum(t.total)`,
      count: rows,
      average: sql`avg(t.subtotal) FILTER (WHERE t."rectifiesId" IS NULL)`,
      pending: sql`coalesce(sum(greatest(t.total + ${rectified} - ${paid}, 0)), 0)`,
      unpaid: sql`count(*) FILTER (WHERE t.total > 0 AND t.total + ${rectified} > ${paid})`,
    },
    dimensions: { customer, series: { key: sql`t.series` } },
  },
  invoiceLines: {
    from: sql`"DocumentLine" t
      JOIN "Invoice" i ON i."organizationId" = t."organizationId" AND i.id = t."invoiceId"
      LEFT JOIN "Customer" c ON c."organizationId" = i."organizationId" AND c.id = i."customerId"
      LEFT JOIN "WorkOrder" w ON w."organizationId" = i."organizationId" AND w.id = i."workOrderId"
      LEFT JOIN "Vehicle" v ON v."organizationId" = w."organizationId" AND v.id = w."vehicleId"
      LEFT JOIN "Product" p ON p."organizationId" = t."organizationId" AND p.id = t."productId"`,
    where: sql`i.status = 'ISSUED'`,
    at: sql`i."issuedAt"`,
    measures: { net: sql`sum(t.net)`, count: rows },
    dimensions: { kind: { key: sql`t.kind::text` }, product, category, make, customer },
  },
  payments: {
    from: sql`"Payment" t
      JOIN "Invoice" i ON i."organizationId" = t."organizationId" AND i.id = t."invoiceId"
      JOIN "Customer" c ON c."organizationId" = i."organizationId" AND c.id = i."customerId"`,
    at: sql`t."paidAt"`,
    measures: { amount: sql`sum(t.amount)`, count: rows },
    dimensions: { method: { key: sql`t.method::text` }, customer },
  },
  quotes: {
    from: sql`"Quote" t ${viaWorkOrder}`,
    at: sql`t."sentAt"`,
    measures: {
      count: rows,
      net: sql`sum(t.subtotal)`,
      acceptance: sql`100.0 * count(*) FILTER (WHERE t.status = 'ACCEPTED') / nullif(count(*), 0)`,
    },
    dimensions: { status: { key: quoteStatus }, customer },
  },
  workOrders: {
    from: workOrderRows,
    at: sql`t."openedAt"`,
    workOrders: true,
    measures: { count: rows, vehicles: sql`count(DISTINCT t."vehicleId")`, customers: sql`count(DISTINCT t."customerId")` },
    dimensions: { status: { key: sql`t.status::text` }, priority: { key: sql`t.priority::text` }, make, customer, vehicle },
  },
  closedWorkOrders: {
    from: workOrderRows,
    where: sql`t.status <> 'CANCELLED'`,
    at: sql`t."closedAt"`,
    workOrders: true,
    measures: { count: rows, leadDays: sql`avg(extract(epoch FROM t."closedAt" - t."openedAt")) / 86400` },
    dimensions: { priority: { key: sql`t.priority::text` }, make, customer, vehicle },
  },
  appointments: {
    from: sql`"Appointment" t ${joinCustomer} ${joinEmployee}
      LEFT JOIN "Lift" l ON l."organizationId" = t."organizationId" AND l.id = t."liftId"`,
    at: sql`t."startAt"`,
    measures: { count: rows, noShowRate: sql`100.0 * count(*) FILTER (WHERE t.status = 'NO_SHOW') / nullif(count(*), 0)` },
    dimensions: { status: { key: sql`t.status::text` }, lift: { key: sql`l.id::text`, label: sql`l.name` }, employee, customer },
  },
  // ponytail: the session (or clock-in) counts entirely in the bucket where it starts; split it if any often crosses midnight.
  workSessions: {
    from: sql`"WorkSession" t ${joinEmployee} ${viaWorkOrder}`,
    at: sql`t."startedAt"`,
    measures: {
      minutes: sql`sum(${sessionMinutes})`,
      tasksDone: sql`count(*) FILTER (WHERE t."closingReason" = 'TASK_DONE')`,
      laborCost: sql`sum(${sessionMinutes} / 60 * t."costRateSnapshot")`,
    },
    dimensions: { employee, make, customer },
  },
  attendance: {
    from: sql`"Attendance" t ${joinEmployee}`,
    at: sql`t."clockIn"`,
    measures: {
      minutes: sql`sum(extract(epoch FROM coalesce(t."clockOut", ${utcNow}) - t."clockIn") / 60 - coalesce((
        SELECT sum(extract(epoch FROM coalesce(b."endAt", ${utcNow}) - b."startAt")) / 60 FROM "AttendanceBreak" b
        WHERE b."organizationId" = t."organizationId" AND b."attendanceId" = t.id), 0))`,
    },
    dimensions: { employee },
  },
  purchases: {
    from: sql`"StockMovement" t ${joinProduct}
      JOIN "PurchaseOrderLine" pl ON pl."organizationId" = t."organizationId" AND pl.id = t."purchaseOrderLineId"
      JOIN "PurchaseOrder" po ON po."organizationId" = pl."organizationId" AND po.id = pl."purchaseOrderId"
      JOIN "Supplier" s ON s."organizationId" = po."organizationId" AND s.id = po."supplierId"`,
    // What is returned to the supplier is subtracted from purchases.
    where: sql`t.type IN ('ENTRY', 'SUPPLIER_RETURN')`,
    at: sql`t."createdAt"`,
    measures: { cost: sql`sum(t."onHandDelta" * coalesce(t."unitCost", 0))`, count: sql`count(*) FILTER (WHERE t.type = 'ENTRY')` },
    dimensions: { supplier, product, category },
  },
  partsUsed: {
    from: sql`"StockMovement" t ${joinProduct}`,
    where: sql`t.type IN ('CONSUME', 'RETURN')`,
    at: sql`t."createdAt"`,
    measures: { quantity: sql`-sum(t."onHandDelta")`, cost: sql`-sum(t."onHandDelta" * coalesce(t."unitCost", 0))` },
    dimensions: { product, category, brand },
  },
  stock: {
    from: sql`"StockBalance" t ${joinProduct}
      LEFT JOIN "Supplier" s ON s."organizationId" = p."organizationId" AND s.id = p."supplierId"`,
    where: sql`p.active`,
    measures: {
      value: sql`sum(t."onHand" * t."avgCost")`,
      products: rows,
      belowMinimum: sql`count(*) FILTER (WHERE p."minStock" > 0 AND t."onHand" - t.reserved <= p."minStock")`,
    },
    dimensions: { category, brand, supplier, product },
  },
  products: {
    from: sql`"Product" t
      JOIN "Product" p ON p.id = t.id
      LEFT JOIN "Supplier" s ON s."organizationId" = t."organizationId" AND s.id = t."supplierId"`,
    at: sql`t."createdAt"`,
    measures: { count: rows },
    dimensions: { category, brand, supplier },
  },
  customers: {
    from: sql`"Customer" t`,
    at: sql`t."createdAt"`,
    measures: { count: rows },
    dimensions: { channel: { key: sql`t."preferredChannel"::text` } },
  },
  vehicles: {
    from: sql`"Vehicle" t`,
    at: sql`t."createdAt"`,
    measures: { count: rows },
    dimensions: { make: { key: sql`upper(trim(t.make))` }, year: { key: sql`t.year::text` } },
  },
  interventions: {
    from: sql`"MachineIntervention" t JOIN "Machine" m ON m."organizationId" = t."organizationId" AND m.id = t."machineId"`,
    where: sql`t.status = 'DONE'`,
    at: sql`t."completedAt"`,
    measures: { count: rows, minutes: sql`sum(t.minutes)`, externalCost: sql`sum(t."externalCost")` },
    dimensions: { kind: { key: sql`t.kind::text` }, place: { key: sql`t.place::text` }, machine: { key: sql`m.id::text`, label: sql`m.code || ' · ' || m.make || ' ' || m.model` } },
  },
  courtesyLoans: {
    from: sql`"CourtesyLoan" t ${joinCustomer}
      JOIN "CourtesyVehicle" cv ON cv."organizationId" = t."organizationId" AND cv.id = t."courtesyVehicleId"`,
    at: sql`t."startAt"`,
    measures: { count: rows, averageDays: sql`avg(extract(epoch FROM coalesce(t."returnedAt", ${utcNow}) - t."startAt")) / 86400` },
    dimensions: { courtesyVehicle: { key: sql`cv.id::text`, label: sql`cv.plate || ' · ' || cv.make || ' ' || cv.model` }, customer },
  },
};
