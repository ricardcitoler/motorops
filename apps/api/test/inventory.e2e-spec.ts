import { randomUUID } from 'node:crypto';
import { createTenantFixture } from './fixtures.js';

describe('Inventory (e2e)', () => {
  let f: Awaited<ReturnType<typeof createTenantFixture>>;
  const cookies: Record<string, string> = {};
  let wo: string;
  let oil: string;

  beforeAll(async () => {
    f = await createTenantFixture({
      recepA: [['A', 'RECEPTION']],
      jefeA: [['A', 'WORKSHOP_MANAGER']],
      mecA: [['A', 'MECHANIC']],
      mec2A: [['A', 'MECHANIC']],
      adminB: [['B', 'ADMIN']],
    });
    for (const name of ['recepA', 'jefeA', 'mecA', 'mec2A', 'adminB']) cookies[name] = await f.login(name);
    const m1 = await f.prisma.employee.create({
      data: { organizationId: f.orgs.A, code: 'M1', name: 'M1', hourlyCost: '20.00', membershipId: f.memberships.mecA },
    });
    wo = await newWorkOrder('6666INV');
    await as('jefeA').post(`/work-orders/${wo}/assignments`, { employeeId: m1.id }).expect(201);
  });

  afterAll(() => f.cleanup());

  const as = (name: string) => ({
    get: (url: string) => f.http().get(`/api/v1${url}`).set('Cookie', cookies[name]),
    post: (url: string, body: object = {}) => f.http().post(`/api/v1${url}`).set('Cookie', cookies[name]).send(body),
    patch: (url: string, body: object) => f.http().patch(`/api/v1${url}`).set('Cookie', cookies[name]).send(body),
  });
  const key = () => randomUUID();
  async function newWorkOrder(plate: string) {
    const customer = (await as('recepA').post('/customers', { name: `Cliente ${plate}` }).expect(201)).body.id;
    const vehicle = (await as('recepA').post('/vehicles', { customerId: customer, plate, make: 'Seat', model: 'León' }).expect(201)).body.id;
    return (await as('recepA').post('/work-orders', { vehicleId: vehicle, complaint: 'Recambios' }).expect(201)).body.id as string;
  }
  const stock = async (id: string, who = 'jefeA') => (await as(who).get(`/products/${id}`).expect(200)).body;
  const setStatus = (id: string, status: 'APPROVED' | 'DIAGNOSIS') =>
    f.prisma.workOrder.update({ where: { id }, data: { status } });

  it('catalogue: unique SKU per workshop, permissions and isolation', async () => {
    const res = await as('jefeA').post('/products', { sku: 'ace 5w30', name: 'Aceite 5W30', unit: 'l', sellPrice: '12.50', minStock: '10' }).expect(201);
    oil = res.body.id;
    expect(res.body).toMatchObject({ sku: 'ACE5W30', onHand: '0', available: '0', avgCost: '0', lowStock: true });
    await as('jefeA').post('/products', { sku: 'ACE5W30', name: 'Otro', sellPrice: '1' }).expect(409);
    await as('mecA').post('/products', { sku: 'X1', name: 'X', sellPrice: '1' }).expect(403);
    await as('adminB').get(`/products/${oil}`).expect(404);
    expect((await as('jefeA').get('/products?q=5w30').expect(200)).body.total).toBe(1);
  });

  it('a partial edit (retiring and reactivating) touches neither the unit nor the minimum stock', async () => {
    await as('jefeA').patch(`/products/${oil}`, { active: false }).expect(200);
    expect(await stock(oil)).toMatchObject({ active: false, unit: 'l', minStock: '10' });
    await as('jefeA').patch(`/products/${oil}`, { active: true }).expect(200);
  });

  it('entries with weighted average cost; the mechanic does not see costs', async () => {
    await as('jefeA').post(`/products/${oil}/entries`, { quantity: '10', unitCost: '10', idempotencyKey: key() }).expect(201);
    const res = await as('jefeA').post(`/products/${oil}/entries`, { quantity: '10', unitCost: '20', idempotencyKey: key() }).expect(201);
    expect(res.body).toMatchObject({ onHand: '20', available: '20', avgCost: '15', lowStock: false });
    expect((await stock(oil, 'mecA')).avgCost).toBeNull();
    await as('mecA').post(`/products/${oil}/entries`, { quantity: '1', unitCost: '1', idempotencyKey: key() }).expect(403);
  });

  it('the same key does not duplicate the movement, even if it arrives twice at once', async () => {
    const k = key();
    const body = { quantity: '4', unitCost: '15', idempotencyKey: k };
    const res = await Promise.all([1, 2, 3].map(() => as('jefeA').post(`/products/${oil}/entries`, body)));
    expect(res.map((r) => r.status)).toEqual([201, 201, 201]);
    expect((await stock(oil)).onHand).toBe('24');
    expect(await f.prisma.stockMovement.count({ where: { idempotencyKey: k } })).toBe(1);
    await as('jefeA').post(`/products/${oil}/adjustments`, { quantity: '-1', reason: 'Rotura', idempotencyKey: k }).expect(422);
  });

  it('concurrent reservations never leave a negative available stock', async () => {
    const res = await Promise.all(
      [1, 2, 3, 4, 5].map(() => as('jefeA').post(`/work-orders/${wo}/parts`, { productId: oil, quantity: '6', idempotencyKey: key() })),
    );
    expect(res.map((r) => r.status).sort((a, b) => a - b)).toEqual([201, 201, 201, 201, 409]);
    expect(await stock(oil)).toMatchObject({ onHand: '24', reserved: '24', available: '0' });
    // One is released to go on.
    const parts = (await as('mecA').get(`/work-orders/${wo}/parts`).expect(200)).body.parts;
    await as('mecA').post(`/parts/${parts[3].id}/release`, { idempotencyKey: key() }).expect(201);
    expect(await stock(oil)).toMatchObject({ reserved: '18', available: '6' });
  });

  it('a mechanic does not touch parts of a work order that is not theirs', async () => {
    await as('mec2A').get(`/work-orders/${wo}/parts`).expect(404);
    await as('mec2A').post(`/work-orders/${wo}/parts`, { productId: oil, quantity: '1', idempotencyKey: key() }).expect(404);
    await as('recepA').post(`/work-orders/${wo}/parts`, { productId: oil, quantity: '1', idempotencyKey: key() }).expect(403);
  });

  it('consumption: only with the work order approved, once, at the average cost of the moment', async () => {
    const [part] = (await as('mecA').get(`/work-orders/${wo}/parts`).expect(200)).body.parts;
    await as('mecA').post(`/parts/${part.id}/consume`, { idempotencyKey: key() }).expect(409);
    await setStatus(wo, 'APPROVED');
    const keys = [key(), key()];
    const res = await Promise.all(keys.map((idempotencyKey) => as('mecA').post(`/parts/${part.id}/consume`, { idempotencyKey })));
    expect(res.map((r) => r.status).sort((a, b) => a - b)).toEqual([201, 409]);
    // Repeating the one that won (it can be either) does not deduct again.
    const k = keys[res.findIndex((r) => r.status === 201)];
    await as('mecA').post(`/parts/${part.id}/consume`, { idempotencyKey: k }).expect(201);
    expect(await stock(oil)).toMatchObject({ onHand: '18', reserved: '12', available: '6' });
    // A later, more expensive entry does not change the cost already consumed.
    await as('jefeA').post(`/products/${oil}/entries`, { quantity: '6', unitCost: '30', idempotencyKey: key() }).expect(201);
    const parts = (await as('jefeA').get(`/work-orders/${wo}/parts`).expect(200)).body;
    expect(parts.parts[0]).toMatchObject({ status: 'CONSUMED', consumption: { unitCost: '15', returnable: '6' } });
    expect(parts.materialCost).toBe('90.00');
    expect((await as('mecA').get(`/work-orders/${wo}/parts`).expect(200)).body.materialCost).toBeNull();
  });

  it('returns: they refer to the consumption and do not exceed what was consumed', async () => {
    const consumption = (await as('jefeA').get(`/work-orders/${wo}/parts`).expect(200)).body.parts[0].consumption;
    const before = await stock(oil);
    await as('mecA').post(`/stock-movements/${consumption.id}/returns`, { quantity: '1', idempotencyKey: key() }).expect(201);
    await as('mecA').post(`/stock-movements/${consumption.id}/returns`, { quantity: '6', idempotencyKey: key() }).expect(409);
    const res = await Promise.all(
      [1, 2].map(() => as('mecA').post(`/stock-movements/${consumption.id}/returns`, { quantity: '3', idempotencyKey: key() })),
    );
    expect(res.map((r) => r.status).sort((a, b) => a - b)).toEqual([201, 409]);
    const after = await stock(oil);
    expect(Number(after.onHand) - Number(before.onHand)).toBe(4);
    const parts = (await as('jefeA').get(`/work-orders/${wo}/parts`).expect(200)).body;
    expect(parts.parts[0].consumption.returnable).toBe('2');
    expect(parts.materialCost).toBe('30.00');
  });

  it('the mechanic does not see in the history movements of work orders not assigned to them', async () => {
    const own = (await as('jefeA').get(`/products/${oil}/movements`).expect(200)).body;
    expect(own.some((m: { workOrderId: string }) => m.workOrderId === wo)).toBe(true);
    const other = (await as('mec2A').get(`/products/${oil}/movements`).expect(200)).body;
    expect(other.some((m: { workOrderId: string }) => m.workOrderId === wo)).toBe(false);
    expect(other.length).toBeGreaterThan(0);
  });

  it('with the work order closed parts are no longer returned', async () => {
    const consumption = (await as('jefeA').get(`/work-orders/${wo}/parts`).expect(200)).body.parts[0].consumption;
    await f.prisma.workOrder.update({ where: { id: wo }, data: { status: 'COMPLETED' } });
    await as('mecA').post(`/stock-movements/${consumption.id}/returns`, { quantity: '1', idempotencyKey: key() }).expect(409);
    await setStatus(wo, 'APPROVED');
  });

  it('adjustments: with a reason and permission, without leaving negative stock', async () => {
    await as('mecA').post(`/products/${oil}/adjustments`, { quantity: '-1', reason: 'Rotura', idempotencyKey: key() }).expect(403);
    await as('jefeA').post(`/products/${oil}/adjustments`, { quantity: '-1', idempotencyKey: key() }).expect(400);
    await as('jefeA').post(`/products/${oil}/adjustments`, { quantity: '-1000', reason: 'Inventario', idempotencyKey: key() }).expect(409);
    const { available } = await stock(oil);
    // It cannot be adjusted below what is reserved.
    await as('jefeA')
      .post(`/products/${oil}/adjustments`, { quantity: `-${Number(available) + 1}`, reason: 'Recuento', idempotencyKey: key() })
      .expect(409);
    await as('jefeA').post(`/products/${oil}/adjustments`, { quantity: '-1', reason: 'Recuento', idempotencyKey: key() }).expect(201);
  });

  it('the history is not edited and rebuilds the balance', async () => {
    const movement = await f.prisma.stockMovement.findFirstOrThrow({ where: { productId: oil } });
    await expect(f.prisma.stockMovement.update({ where: { id: movement.id }, data: { reason: 'cambiado' } })).rejects.toThrow();
    const sum = await f.prisma.stockMovement.aggregate({ where: { productId: oil }, _sum: { onHandDelta: true, reservedDelta: true } });
    const balance = await f.prisma.stockBalance.findFirstOrThrow({ where: { productId: oil } });
    expect(sum._sum.onHandDelta?.toString()).toBe(balance.onHand.toString());
    expect(sum._sum.reservedDelta?.toString()).toBe(balance.reserved.toString());
    const history = (await as('jefeA').get(`/products/${oil}/movements`).expect(200)).body;
    expect(history[0]).toMatchObject({ type: 'ADJUST', reason: 'Recuento', actorName: 'jefeA' });
  });

  it('a work order with pending reservations is not completed; cancelling releases them', async () => {
    const other = await newWorkOrder('7777INV');
    await as('jefeA').post(`/work-orders/${other}/parts`, { productId: oil, quantity: '2', idempotencyKey: key() }).expect(201);
    const reservedBefore = (await stock(oil)).reserved;
    await f.prisma.workOrder.update({ where: { id: other }, data: { status: 'IN_PROGRESS' } });
    await f.prisma.workTask.create({ data: { organizationId: f.orgs.A, workOrderId: other, description: 'Hecha', status: 'DONE' } });
    await as('jefeA').post(`/work-orders/${other}/transitions`, { to: 'QUALITY_CHECK' }).expect(409);
    await as('jefeA').post(`/work-orders/${other}/transitions`, { to: 'CANCELLED', reason: 'El cliente no repara' }).expect(201);
    const parts = (await as('jefeA').get(`/work-orders/${other}/parts`).expect(200)).body.parts;
    expect(parts[0].status).toBe('RELEASED');
    expect(Number(reservedBefore) - Number((await stock(oil)).reserved)).toBe(2);
    await as('jefeA').post(`/work-orders/${other}/parts`, { productId: oil, quantity: '1', idempotencyKey: key() }).expect(409);
  });
});
