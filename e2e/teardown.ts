import { execFileSync } from 'node:child_process';

// Deletes what the interface tests create in the demo database: prefixes "Cliente E2E" and "E2E" (also SKUs, suppliers, plates and courtesy cars), the
// broadcasts with subject "E2E", and the clock-ins, sessions, corrections and notification consents created since E2E_STARTED_AT (the tests clock in with seed users).
// It runs in a separate process: Playwright's transformer does not support Prisma's ESM client.
const script = `
import { createPrismaClient } from '@motorops/db';
const prisma = createPrismaClient();
await prisma.staffNotice.deleteMany({ where: { createdAt: { gte: new Date(process.env.E2E_STARTED_AT) } } });
await prisma.absence.deleteMany({ where: { createdAt: { gte: new Date(process.env.E2E_STARTED_AT) } } });
await prisma.auditEvent.deleteMany({ where: { resourceType: 'Absence', at: { gte: new Date(process.env.E2E_STARTED_AT) } } });
await prisma.holiday.deleteMany({ where: { name: { startsWith: 'E2E' } } });
const customers = { name: { startsWith: 'Cliente E2E ' } };
const wo = { workOrder: { customer: customers } };
// Invoices made by hand have no work order: they are found through their customer.
const inv = { customer: customers };
const since = { gte: new Date(process.env.E2E_STARTED_AT) };
const sessions = await prisma.workSession.findMany({ where: { createdAt: since }, select: { id: true } });
const attendances = await prisma.attendance.findMany({ where: { createdAt: since }, select: { id: true } });
const ids = [...sessions, ...attendances].map((r) => r.id);
await prisma.auditEvent.deleteMany({ where: { resourceId: { in: ids } } });
await prisma.workSession.deleteMany({ where: { id: { in: sessions.map((r) => r.id) } } });
await prisma.attendanceBreak.deleteMany({ where: { attendanceId: { in: attendances.map((r) => r.id) } } });
await prisma.attendance.deleteMany({ where: { id: { in: attendances.map((r) => r.id) } } });
// Accesses given to accounts of another workshop and not confirmed (the link is deleted with them).
const pending = await prisma.membership.findMany({ where: { pending: true, createdAt: since }, select: { id: true } });
await prisma.auditEvent.deleteMany({ where: { resourceId: { in: pending.map((r) => r.id) } } });
await prisma.membership.deleteMany({ where: { id: { in: pending.map((r) => r.id) } } });
const e2eSuppliers = { supplier: { name: { startsWith: 'E2E' } } };
const received = await prisma.supplierInvoice.findMany({ where: e2eSuppliers, select: { id: true } });
await prisma.auditEvent.deleteMany({ where: { resourceId: { in: received.map((r) => r.id) } } });
await prisma.supplierPayment.deleteMany({ where: { invoice: e2eSuppliers } });
await prisma.supplierInvoice.deleteMany({ where: e2eSuppliers });
const e2eProducts = { product: { sku: { startsWith: 'E2E' } } };
await prisma.stockMovement.deleteMany({ where: { ...e2eProducts, referenceId: { not: null } } });
await prisma.stockMovement.deleteMany({ where: e2eProducts });
await prisma.reservation.deleteMany({ where: e2eProducts });
await prisma.stockBalance.deleteMany({ where: e2eProducts });
await prisma.jobTemplate.deleteMany({ where: { name: { startsWith: 'E2E' } } });
await prisma.deliveryNote.deleteMany({ where: e2eSuppliers });
await prisma.messageDelivery.deleteMany({ where: { purchaseOrder: e2eSuppliers } });
await prisma.purchaseOrderLine.deleteMany({ where: { purchaseOrder: e2eSuppliers } });
await prisma.purchaseOrder.deleteMany({ where: e2eSuppliers });
await prisma.supplier.deleteMany({ where: { name: { startsWith: 'E2E' } } });
await prisma.product.deleteMany({ where: { sku: { startsWith: 'E2E' } } });
await prisma.courtesyLoan.deleteMany({ where: { OR: [{ vehicle: { plate: { startsWith: 'E2E' } } }, { customer: customers }] } });
await prisma.courtesyVehicle.deleteMany({ where: { plate: { startsWith: 'E2E' } } });
// Seed parts sold or returned on test invoices: they are taken off the balance before being deleted.
await prisma.$executeRaw\`
  UPDATE "StockBalance" b SET "onHand" = b."onHand" - m.oh
  FROM (SELECT sm."productId", sum(sm."onHandDelta") oh FROM "StockMovement" sm
        JOIN "Invoice" i ON i.id = sm."invoiceId" JOIN "Customer" c ON c.id = i."customerId"
        WHERE c.name LIKE 'Cliente E2E %' GROUP BY sm."productId") m
  WHERE b."productId" = m."productId"\`;
await prisma.stockMovement.deleteMany({ where: { invoice: inv, referenceId: { not: null } } });
await prisma.stockMovement.deleteMany({ where: { invoice: inv } });
// Billing of the test work orders (issued invoices can only be deleted with motorops.allow_purge).
await prisma.$transaction([
  prisma.$executeRaw\`SELECT set_config('motorops.allow_purge', 'on', true)\`,
  prisma.billingRecord.deleteMany({ where: { invoice: inv } }),
  prisma.workOrderSignature.deleteMany({ where: wo }),
  prisma.attachment.deleteMany({ where: { handover: { contract: { customer: customers } } } }),
  prisma.machineReview.deleteMany({ where: { OR: [{ machine: { code: { startsWith: 'E2E' } } }, { vehicle: { customer: customers } }] } }),
  prisma.fleetHandover.deleteMany({ where: { contract: { customer: customers } } }),
  prisma.machineInterventionSignature.deleteMany({ where: { intervention: { machine: { code: { startsWith: 'E2E' } } } } }),
  prisma.messageDelivery.deleteMany({ where: { OR: [{ customer: customers }, { vehicle: { plate: { startsWith: 'E2E' } } }] } }),
  prisma.payment.deleteMany({ where: { invoice: inv } }),
  prisma.documentLine.deleteMany({ where: { OR: [{ invoice: inv }, { quote: wo }] } }),
  prisma.invoice.deleteMany({ where: { ...inv, rectifiesId: { not: null } } }),
  prisma.invoice.deleteMany({ where: inv }),
  prisma.quote.deleteMany({ where: wo }),
]);
// The series counters go back to the last number left, so as not to leave gaps in the demo.
await prisma.$executeRaw\`
  UPDATE "InvoiceSeries" s SET "lastNumber" = coalesce((SELECT max(i.number) FROM "Invoice" i
    WHERE i."organizationId" = s."organizationId" AND i.series = s.code), 0)\`;
// Movements of seed products on test work orders: they are taken off the balance before being deleted.
await prisma.$executeRaw\`
  UPDATE "StockBalance" b SET "onHand" = b."onHand" - m.oh, "reserved" = b."reserved" - m.r
  FROM (SELECT sm."productId", sum(sm."onHandDelta") oh, sum(sm."reservedDelta") r FROM "StockMovement" sm
        JOIN "WorkOrder" w ON w.id = sm."workOrderId" JOIN "Customer" c ON c.id = w."customerId"
        WHERE c.name LIKE 'Cliente E2E %' GROUP BY sm."productId") m
  WHERE b."productId" = m."productId"\`;
await prisma.stockMovement.deleteMany({ where: { ...wo, referenceId: { not: null } } });
await prisma.stockMovement.deleteMany({ where: wo });
await prisma.reservation.deleteMany({ where: wo });
await prisma.attachment.deleteMany({ where: { OR: [wo, { filename: { startsWith: 'E2E' } }, { vehicle: { plate: { startsWith: 'E2E' } } }, { vehicle: { customer: customers } }] } });
await prisma.inspection.deleteMany({ where: wo });
await prisma.workOrderTransition.deleteMany({ where: wo });
await prisma.assignment.deleteMany({ where: wo });
await prisma.workTask.deleteMany({ where: wo });
await prisma.workOrder.deleteMany({ where: { customer: customers } });
await prisma.appointment.deleteMany({ where: { customer: customers } });
await prisma.bookingRequest.deleteMany({ where: { name: customers.name } });
await prisma.messageDelivery.deleteMany({ where: { type: 'BOOKING_REJECTED', to: { startsWith: 'e2e-' } } });
await prisma.messageDelivery.deleteMany({ where: { machineOffer: { customer: customers } } });
const e2eOffers = await prisma.machineOffer.findMany({ where: { customer: customers }, select: { id: true } });
await prisma.auditEvent.deleteMany({ where: { resourceId: { in: e2eOffers.map((r) => r.id) } } });
await prisma.machineOffer.deleteMany({ where: { customer: customers } });
await prisma.catalogModel.deleteMany({ where: { model: { startsWith: 'E2E' } } });
await prisma.lift.deleteMany({ where: { name: { startsWith: 'E2E' } } });
await prisma.calendarEvent.deleteMany({ where: { title: { startsWith: 'E2E' } } });
await prisma.fleetContract.deleteMany({ where: { customer: customers } });
await prisma.attachment.deleteMany({ where: { intervention: { machine: { code: { startsWith: 'E2E' } } } } });
await prisma.machineIntervention.deleteMany({ where: { machine: { code: { startsWith: 'E2E' } } } });
await prisma.machine.deleteMany({ where: { code: { startsWith: 'E2E' } } });
await prisma.vehicle.deleteMany({ where: { plate: { startsWith: 'E2E' } } });
await prisma.vehicle.deleteMany({ where: { customer: customers } });
await prisma.customer.deleteMany({ where: customers });
// Notices: test templates and the consents that the tests change on seed customers.
const templates = await prisma.messageTemplate.findMany({ where: { name: { startsWith: 'E2E' } }, select: { id: true } });
await prisma.auditEvent.deleteMany({ where: { resourceId: { in: templates.map((r) => r.id) } } });
await prisma.messageTemplate.deleteMany({ where: { id: { in: templates.map((r) => r.id) } } });
await prisma.customerChannelConsent.deleteMany({ where: { recordedAt: since } });
const broadcasts = { broadcast: { subject: { startsWith: 'E2E' } } };
await prisma.messageDelivery.deleteMany({ where: broadcasts });
const e2eBroadcasts = await prisma.broadcast.findMany({ where: { subject: { startsWith: 'E2E' } }, select: { id: true } });
await prisma.auditEvent.deleteMany({ where: { resourceId: { in: e2eBroadcasts.map((r) => r.id) } } });
await prisma.broadcast.deleteMany({ where: { subject: { startsWith: 'E2E' } } });
const roles = await prisma.customRole.findMany({ where: { name: { startsWith: 'E2E' } }, select: { id: true } });
const roleIds = roles.map((r) => r.id);
// If the test was cut short, the access goes back to its seed role.
await prisma.membership.updateMany({ where: { customRoleId: { in: roleIds } }, data: { role: 'MECHANIC', customRoleId: null } });
await prisma.auditEvent.deleteMany({ where: { resourceId: { in: roleIds } } });
await prisma.customRole.deleteMany({ where: { id: { in: roleIds } } });
// Logo left by a test that was cut short (only the one uploaded in this run).
await prisma.organizationLogo.deleteMany({ where: { updatedAt: since } });
await prisma.employee.deleteMany({ where: { code: { startsWith: 'E2E' } } });
await prisma.dashboard.deleteMany({ where: { name: { startsWith: 'E2E' } } });
await prisma.chat.deleteMany({ where: { createdAt: since } });
await prisma.assistantChange.deleteMany({ where: { createdAt: since } });
await prisma.auditEvent.deleteMany({ where: { action: { in: ['import.create', 'assistant.create', 'assistant.update'] }, at: since } });
await prisma.mcpKey.deleteMany({ where: { name: { startsWith: 'E2E' } } });
await prisma.auditEvent.deleteMany({ where: { resourceType: { in: ['AiSettings', 'McpKey'] }, at: since } });
// Accounts created by the tests, with their accesses.
const accounts = await prisma.user.findMany({ where: { email: { startsWith: 'e2e-' }, createdAt: since }, select: { id: true, memberships: { select: { id: true } } } });
const accountIds = accounts.map((r) => r.id);
await prisma.auditEvent.deleteMany({ where: { OR: [{ actorUserId: { in: accountIds } }, { resourceId: { in: accounts.flatMap((r) => r.memberships.map((m) => m.id)) } }] } });
await prisma.membership.deleteMany({ where: { userId: { in: accountIds } } });
await prisma.user.deleteMany({ where: { id: { in: accountIds } } });
await prisma.$disconnect();
`;

export default function teardown() {
  execFileSync(process.execPath, ['--input-type=module', '-e', script], { stdio: 'inherit', env: process.env });
}
