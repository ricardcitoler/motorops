import { randomUUID } from 'node:crypto';
import { createTenantFixture } from './fixtures.js';

describe('Analytics (e2e)', () => {
  let f: Awaited<ReturnType<typeof createTenantFixture>>;
  const cookies: Record<string, string> = {};
  let regular: string;
  const as = (name: string) => ({
    get: (url: string) => f.http().get(`/api/v1${url}`).set('Cookie', cookies[name]),
    post: (url: string, body: object = {}) => f.http().post(`/api/v1${url}`).set('Cookie', cookies[name]).send(body),
  });
  const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString();
  // Four weeks up to tomorrow: what is created now falls in the last bucket.
  const period = `?from=${day(-27)}&to=${day(1)}&bucket=week`;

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

    // A customer who already came two months ago (returning) and a new one.
    const regularCustomer = (await as('recepA').post('/customers', { name: 'Cliente habitual' }).expect(201)).body.id;
    const newCustomer = (await as('recepA').post('/customers', { name: 'Cliente nuevo' }).expect(201)).body.id;
    const v1 = (await as('recepA').post('/vehicles', { customerId: regularCustomer, plate: '1111ANA', make: 'Seat', model: 'Ibiza', year: 2012 }).expect(201)).body.id;
    const v2 = (await as('recepA').post('/vehicles', { customerId: newCustomer, plate: '2222ANA', make: 'seat', model: 'León' }).expect(201)).body.id;
    const old = (await as('recepA').post('/work-orders', { vehicleId: v1, complaint: 'Revisión antigua' }).expect(201)).body.id;
    await f.prisma.workOrder.update({ where: { id: old }, data: { openedAt: new Date(Date.now() - 60 * 86_400_000) } });
    regular = (await as('recepA').post('/work-orders', { vehicleId: v1, complaint: 'Ruido' }).expect(201)).body.id;
    await as('recepA').post('/work-orders', { vehicleId: v2, complaint: 'Frenos' }).expect(201);

    // A €200 invoice (labour 150 + other 50) partly paid by card.
    await f.prisma.workOrder.update({ where: { id: regular }, data: { status: 'COMPLETED' } });
    const invoice = (await as('contaA').post(`/work-orders/${regular}/invoices`).expect(201)).body.id;
    await f.prisma.documentLine.deleteMany({ where: { invoiceId: invoice } });
    await as('contaA').post(`/invoices/${invoice}/lines`, { kind: 'LABOR', description: 'Mano de obra', quantity: '1', unitPrice: '150' }).expect(201);
    await as('contaA').post(`/invoices/${invoice}/lines`, { kind: 'OTHER', description: 'Varios', quantity: '1', unitPrice: '50' }).expect(201);
    await as('contaA').post(`/invoices/${invoice}/issue`, {}).expect(201);
    await as('contaA').post(`/invoices/${invoice}/payments`, { amount: '100', method: 'CARD', idempotencyKey: randomUUID() }).expect(201);
  });

  afterAll(() => f.cleanup());

  it('weekly series: invoicing by type, new and returning customers, vehicles and work orders', async () => {
    const a = (await as('adminA').get(`/analytics${period}`).expect(200)).body;
    expect(a.bucket).toBe('week');
    expect(a.buckets.length).toBeGreaterThanOrEqual(4);
    const last = a.buckets.length - 1;
    expect(a.revenue.byBucket[last]).toEqual({ labor: '150.00', parts: '0.00', other: '50.00' });
    expect(a.revenue).toMatchObject({
      invoicedNet: { current: '200.00', previous: '0.00' },
      invoiceCount: { current: 1, previous: 0 },
      averageTicket: '200.00',
      collected: '100.00',
      topCustomers: [{ name: 'Cliente habitual', amount: '200.00' }],
    });
    expect(a.revenue.collectedByMethod).toContainEqual({ method: 'CARD', amount: '100.00' });
    expect(a.customers).toMatchObject({ active: 2, returning: 1, created: { current: 2, previous: 0 } });
    expect(a.customers.newByBucket[last]).toBe(1);
    expect(a.customers.returningByBucket[last]).toBe(1);
    // Makes regardless of capitals; the old work order is not in the period.
    expect(a.vehicles).toMatchObject({ serviced: 2, topMakes: [{ name: 'SEAT', count: 2 }], created: { current: 2 } });
    expect(a.vehicles.byAge).toContainEqual({ band: 'unknown', count: 1 });
    expect(a.workOrders.opened).toEqual({ current: 2, previous: 0 });
    expect(a.employees.rows).toEqual([]);
    expect(a.purchases).toMatchObject({ received: { current: '0.00' }, ordersSent: 0 });
  });

  it("each block is trimmed by its data's permission", async () => {
    const jefe = (await as('jefeA').get(`/analytics${period}`).expect(200)).body;
    expect(jefe.revenue).not.toBeNull();
    expect(jefe.purchases).not.toBeNull();
    await as('recepA').get(`/analytics${period}`).expect(403);
    await as('mecA').get(`/analytics${period}`).expect(403);
    await as('adminA').get(`/analytics?from=${day(1)}&to=${day(-1)}`).expect(400);
  });

  it('another workshop sees nothing of A', async () => {
    const b = (await as('adminB').get(`/analytics${period}`).expect(200)).body;
    expect(b.revenue.invoicedNet.current).toBe('0.00');
    expect(b.customers.active).toBe(0);
    expect(b.workOrders.opened.current).toBe(0);
  });
});
