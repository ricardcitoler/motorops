import { randomUUID } from 'node:crypto';
import { createTenantFixture } from './fixtures.js';

describe('Dashboard, reports and audit (e2e)', () => {
  let f: Awaited<ReturnType<typeof createTenantFixture>>;
  const cookies: Record<string, string> = {};
  let m1: string;
  let invoiced: string;
  const as = (name: string) => ({
    get: (url: string) => f.http().get(`/api/v1${url}`).set('Cookie', cookies[name]),
    post: (url: string, body: object = {}) => f.http().post(`/api/v1${url}`).set('Cookie', cookies[name]).send(body),
  });
  const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString();
  const now = `?from=${day(-1)}&to=${day(1)}`;
  const march = '?from=2001-03-01T00:00:00Z&to=2001-03-02T00:00:00Z';

  beforeAll(async () => {
    f = await createTenantFixture({
      recepA: [['A', 'RECEPTION']],
      jefeA: [['A', 'WORKSHOP_MANAGER']],
      mecA: [['A', 'MECHANIC']],
      contaA: [['A', 'ACCOUNTING']],
      adminA: [['A', 'ADMIN']],
      adminB: [['B', 'ADMIN']],
    });
    for (const name of Object.keys(f.memberships)) cookies[name] = await f.login(name);
    const organizationId = f.orgs.A;
    const actor = (await f.prisma.membership.findUniqueOrThrow({ where: { id: f.memberships.adminA } })).userId;
    m1 = (await f.prisma.employee.create({ data: { organizationId, code: 'M1', name: 'Mecánico 1', hourlyCost: '20.00', membershipId: f.memberships.mecA } })).id;

    const customer = (await as('recepA').post('/customers', { name: 'Cliente informes', email: 'informes@clientes.test' }).expect(201)).body.id;
    const vehicle = (await as('recepA').post('/vehicles', { customerId: customer, plate: '7777INF', make: 'Kia', model: 'Rio' }).expect(201)).body.id;
    const newWo = async () => (await as('recepA').post('/work-orders', { vehicleId: vehicle, complaint: 'Informes' }).expect(201)).body.id as string;
    const [wo1, wo2] = [await newWo(), await newWo()];
    await newWo(); // unassigned: the mechanic does not count it

    // wo1: 1 h estimated, 3 h 30 min worked on 1/3/2001 at €20/h, 1.5 parts at €15.50 → cost 70 + 23.25.
    const done = await f.prisma.workTask.create({ data: { organizationId, workOrderId: wo1, description: 'Hecha', estimatedMinutes: 60, status: 'DONE' } });
    const pending = await f.prisma.workTask.create({ data: { organizationId, workOrderId: wo2, description: 'Pendiente', estimatedMinutes: 90 } });
    for (const [workOrderId, taskId] of [[wo1, done.id], [wo2, pending.id]]) {
      await f.prisma.assignment.create({ data: { organizationId, workOrderId, taskId, employeeId: m1, assignedByUserId: actor } });
    }
    const attendance = await f.prisma.attendance.create({
      data: { organizationId, employeeId: m1, clockIn: new Date('2001-03-01T08:00:00Z'), clockOut: new Date('2001-03-01T16:00:00Z'), createdByUserId: actor },
    });
    await f.prisma.attendanceBreak.create({ data: { organizationId, attendanceId: attendance.id, startAt: new Date('2001-03-01T12:30:00Z'), endAt: new Date('2001-03-01T13:30:00Z') } });
    await f.prisma.workSession.create({
      data: { organizationId, employeeId: m1, workOrderId: wo1, taskId: done.id, startedAt: new Date('2001-03-01T09:00:00Z'), endedAt: new Date('2001-03-01T12:30:00Z'), costRateSnapshot: '20.00', startedByUserId: actor, endedByUserId: actor, closingReason: 'TASK_DONE' },
    });
    const product = (await as('jefeA').post('/products', { sku: 'INF-01', name: 'Pieza', sellPrice: '30', minStock: '5' }).expect(201)).body.id;
    const consume = await f.prisma.stockMovement.create({
      data: { organizationId, productId: product, workOrderId: wo1, type: 'CONSUME', onHandDelta: '-2', reservedDelta: '0', unitCost: '15.5', actorUserId: actor },
    });
    await f.prisma.stockMovement.create({
      data: { organizationId, productId: product, workOrderId: wo1, type: 'RETURN', onHandDelta: '0.5', reservedDelta: '0', unitCost: '15.5', referenceId: consume.id, actorUserId: actor },
    });

    // Invoice of wo1: €200 + VAT, issued with email and partly paid.
    await f.prisma.workOrder.update({ where: { id: wo1 }, data: { status: 'COMPLETED' } });
    invoiced = (await as('contaA').post(`/work-orders/${wo1}/invoices`).expect(201)).body.id;
    await f.prisma.documentLine.deleteMany({ where: { invoiceId: invoiced } });
    await as('contaA').post(`/invoices/${invoiced}/lines`, { kind: 'OTHER', description: 'Reparación', quantity: '1', unitPrice: '200' }).expect(201);
    await as('contaA').post(`/invoices/${invoiced}/issue`, { sendEmail: true }).expect(201);
    await as('contaA').post(`/invoices/${invoiced}/payments`, { amount: '50', method: 'CASH', idempotencyKey: randomUUID() }).expect(201);
  });

  afterAll(() => f.cleanup());

  it('full summary for the office, with direct gross margin per work order', async () => {
    const o = (await as('adminA').get(`/reports/overview${now}`).expect(200)).body;
    expect(o.workOrdersByStatus.reduce((s: number, r: { count: number }) => s + r.count, 0)).toBe(3);
    expect(o.appointmentsToday).toBe(0);
    expect(o.lowStock).toEqual([expect.objectContaining({ sku: 'INF-01', available: '0', minStock: '5' })]);
    expect(o.billing).toEqual({ invoicedNet: '200.00', invoiceCount: 1, outstanding: '192.00', outstandingCount: 1 });
    expect(o.margins).toEqual([
      expect.objectContaining({ revenue: '200.00', partsCost: '23.25', laborCost: '70.00', margin: '106.75', marginPct: 0.53375 }),
    ]);
  });

  it('each role only sees its blocks; the mechanic, only their work orders', async () => {
    const mec = (await as('mecA').get(`/reports/overview${now}`).expect(200)).body;
    expect(mec.workOrdersByStatus.reduce((s: number, r: { count: number }) => s + r.count, 0)).toBe(2);
    expect(mec).toMatchObject({ appointmentsToday: null, billing: null, time: null, margins: null });
    const jefe = (await as('jefeA').get(`/reports/overview${march}`).expect(200)).body;
    expect(jefe.margins).toBeNull();
    expect(jefe.time).toEqual({ presenceMinutes: 420, workedMinutes: 210, ratio: 0.5 });
    await as('adminA').get('/reports/overview?from=2001-03-02T00:00:00Z&to=2001-03-01T00:00:00Z').expect(400);
  });

  it('what is due today: deliveries, calls, parts and stalled jobs, according to the role', async () => {
    const organizationId = f.orgs.A;
    const today = async (who: string) => (await as(who).get('/reports/today').expect(200)).body;
    const wo = await f.prisma.workOrder.findFirstOrThrow({ where: { organizationId, status: 'DRAFT', assignments: { some: {} } } });
    const other = await f.prisma.workOrder.findFirstOrThrow({ where: { organizationId, status: 'DRAFT', assignments: { none: {} } } });
    // Promised for yesterday and on hold; the other, in progress and untouched for ten days.
    await f.prisma.workOrder.update({ where: { id: wo.id }, data: { status: 'ON_HOLD', holdReason: 'PARTS', promisedAt: new Date(day(-1)) } });
    await f.prisma.workOrder.update({ where: { id: other.id }, data: { status: 'IN_PROGRESS', promisedAt: new Date(day(30)) } });
    expect((await today('jefeA')).stalled.items.map((w: { id: string }) => w.id)).toEqual([wo.id]);
    await f.prisma.workOrderTransition.updateMany({ where: { workOrderId: other.id }, data: { at: new Date(day(-10)) } });

    const actor = (await f.prisma.membership.findUniqueOrThrow({ where: { id: f.memberships.adminA } })).userId;
    await f.prisma.quote.create({ data: { organizationId, workOrderId: wo.id, version: 1, status: 'SENT', sentAt: new Date(day(-2)), createdByUserId: actor } });
    await f.prisma.bookingRequest.create({ data: { organizationId, startAt: new Date(day(3)), endAt: new Date(day(3.05)), name: 'Pide cita', phone: '600000001', email: 'cita@clientes.test', plate: '0001AAA', make: 'Seat', model: 'Ibiza', reason: 'Revisión' } });
    const supplier = await f.prisma.supplier.create({ data: { organizationId, name: 'Proveedor hoy' } });
    const product = await f.prisma.product.findFirstOrThrow({ where: { organizationId } });
    for (const [number, days] of [[901, -2], [902, 5]]) {
      await f.prisma.purchaseOrder.create({
        data: { organizationId, number, supplierId: supplier.id, status: 'SENT', expectedAt: new Date(day(days)), createdById: actor, lines: { create: { productId: product.id, quantity: 2, unitCost: 1, workOrderId: wo.id } } },
      });
    }

    const boss = await today('jefeA');
    // The completed one has no promised date: it goes last. The one promised for a month from now does not come up.
    expect(boss.deliveries).toMatchObject({ total: 2, items: [{ id: wo.id, late: true }, { status: 'COMPLETED', late: false }] });
    expect(boss.stalled.items.map((w: { id: string }) => w.id).sort()).toEqual([wo.id, other.id].sort());
    expect(boss.arrivals).toMatchObject({ total: 1, items: [{ code: 'PC-00901', late: true, products: ['Pieza'], workOrders: [{ id: wo.id }] }] });
    const desk = await today('recepA');
    // Completed without a "vehicle ready" notification, unanswered quote and appointment to be confirmed.
    expect(desk.calls.items.map((c: { kind: string }) => c.kind).sort()).toEqual(['BOOKING', 'QUOTE', 'READY']);
    const mechanic = await today('mecA');
    expect(mechanic.calls).toBeNull();
    expect(mechanic.stalled.items.map((w: { id: string }) => w.id)).toEqual([wo.id]);
    expect(await today('adminB')).toEqual({ olderFinished: 0, deliveries: { items: [], total: 0 }, stalled: { items: [], total: 0 }, calls: { items: [], total: 0 }, arrivals: { items: [], total: 0 }, machines: { items: [], total: 0 }, offers: { items: [], total: 0 } });

    await f.prisma.workOrder.updateMany({ where: { id: { in: [wo.id, other.id] } }, data: { status: 'DRAFT', holdReason: null } });
  });

  it('utilisation per employee: net attendance, logged time, workload and deviation', async () => {
    const rows = (await as('jefeA').get(`/reports/worker-utilization${march}`).expect(200)).body;
    expect(rows).toEqual([
      { employeeId: m1, code: 'M1', name: 'Mecánico 1', presenceMinutes: 420, workedMinutes: 210, ratio: 0.5, plannedMinutes: 90, estimatedMinutes: 60, actualMinutes: 210 },
    ]);
    await as('recepA').get(`/reports/worker-utilization${march}`).expect(403);
    await as('mecA').get(`/reports/worker-utilization${march}`).expect(403);
  });

  it('another workshop sees nothing of A', async () => {
    const b = (await as('adminB').get(`/reports/overview${now}`).expect(200)).body;
    expect(b).toMatchObject({ workOrdersByStatus: [], lowStock: [], margins: [] });
    expect(b.billing).toEqual({ invoicedNet: '0.00', invoiceCount: 0, outstanding: '0.00', outstandingCount: 0 });
    expect((await as('adminB').get(`/reports/worker-utilization${march}`).expect(200)).body).toEqual([]);
    expect((await as('adminB').get('/message-deliveries').expect(200)).body.total).toBe(0);
    expect((await as('adminB').get('/audit-events').expect(200)).body.total).toBe(0);
  });

  it("accountant's file: issued, received with their invoice's VAT and payments in the period", async () => {
    const organizationId = f.orgs.A;
    const createdById = (await f.prisma.membership.findUniqueOrThrow({ where: { id: f.memberships.adminA } })).userId;
    const supplierId = (await f.prisma.supplier.create({ data: { organizationId, name: 'Recambios Gestoría', taxId: 'B12345674' } })).id;
    const received = (number: string, status: 'DRAFT' | 'POSTED', issueDate: string) =>
      f.prisma.supplierInvoice.create({
        data: {
          organizationId, supplierId, number, status, createdById, issueDate: new Date(issueDate), dueDate: new Date(issueDate), subtotal: '30', taxTotal: '3.11', total: '33.11',
          lines: { create: [['10', '21', '2.11'], ['10', '0', '0'], ['10', '10', '1']].map(([base, taxRate, tax]) => ({ concept: 'Material', base, taxRate, tax })) },
        },
      });
    const today = new Date().toISOString().slice(0, 10);
    await received('G-1', 'POSTED', today);
    await received('G-2', 'DRAFT', today);
    await received('G-3', 'POSTED', '2001-03-01');

    const data = (await as('contaA').get(`/reports/advisor-export${now}`).expect(200)).body;
    expect(data.issued).toEqual([expect.objectContaining({ code: expect.stringMatching(/^F/), customerName: 'Cliente informes', rectifies: null, taxes: [{ rate: '21.00', base: '200.00', tax: '42.00' }] })]);
    // 2.11 and not 2.10: the VAT amount is the one on the supplier's invoice.
    expect(data.received).toEqual([
      { number: 'G-1', date: today, supplierName: 'Recambios Gestoría', supplierTaxId: 'B12345674', taxes: [{ rate: '0.00', base: '10.00', tax: '0.00' }, { rate: '10.00', base: '10.00', tax: '1.00' }, { rate: '21.00', base: '10.00', tax: '2.11' }] },
    ]);
    expect(data.receivedDrafts).toBe(1);
    expect(data.payments).toEqual([expect.objectContaining({ invoiceCode: data.issued[0].code, amount: '50.00', method: 'CASH' })]);

    // Another period: neither today's invoice nor today's payment.
    const old = (await as('contaA').get('/reports/advisor-export?from=2001-02-28T23:00:00Z&to=2001-03-01T23:00:00Z').expect(200)).body;
    expect(old).toMatchObject({ issued: [], received: [{ number: 'G-3' }], payments: [] });
    // The front desk does not see purchases; the mechanic, nothing; the other workshop, its own.
    expect((await as('recepA').get(`/reports/advisor-export${now}`).expect(200)).body).toMatchObject({ received: null, receivedDrafts: 0 });
    await as('mecA').get(`/reports/advisor-export${now}`).expect(403);
    expect((await as('adminB').get(`/reports/advisor-export${now}`).expect(200)).body).toEqual({ issued: [], received: [], receivedDrafts: 0, payments: [] });
  });

  it('tracking of emails and audit log of critical operations', async () => {
    const emails = (await as('contaA').get('/message-deliveries?status=PENDING').expect(200)).body;
    expect(emails.items).toEqual([expect.objectContaining({ invoiceId: invoiced, type: 'INVOICE_ISSUED', channel: 'EMAIL', status: 'PENDING' })]);
    await as('mecA').get('/message-deliveries').expect(403);

    await as('jefeA').get('/audit-events').expect(403);
    const audit = (await as('adminA').get('/audit-events').expect(200)).body.items;
    expect(audit.map((a: { action: string }) => a.action)).toEqual(['payment.create', 'invoice.issue']);
    expect(audit[1]).toMatchObject({ actorName: 'contaA', resourceType: 'Invoice', resourceId: invoiced });
  });

  // The last one: it leaves corrected the invoice the others look at.
  it('a credited invoice no longer counts as debt once its credit note is issued', async () => {
    const billing = async () => (await as('contaA').get(`/reports/overview${now}`).expect(200)).body.billing;
    const rect = (await as('contaA').post(`/invoices/${invoiced}/rectify`, { reason: 'Error' }).expect(201)).body.id;
    expect(await billing()).toMatchObject({ outstanding: '192.00', outstandingCount: 1 });
    await as('contaA').post(`/invoices/${rect}/issue`, { sendEmail: false }).expect(201);
    expect(await billing()).toMatchObject({ outstanding: '0.00', outstandingCount: 0 });
  });
});
