import { randomUUID } from 'node:crypto';
import { createTenantFixture } from './fixtures.js';

describe('Selling parts on invoices without a work order (e2e)', () => {
  let f: Awaited<ReturnType<typeof createTenantFixture>>;
  let cookie: string;
  let customer: string;
  let pads: string;
  let oil: string;
  const req = (method: 'get' | 'post' | 'patch' | 'delete', url: string, body?: object) => f.http()[method](`/api/v1${url}`).set('Cookie', cookie).send(body);
  const onHand = async (id: string) => (await req('get', `/products/${id}`).expect(200)).body.onHand;
  const draft = async () => (await req('post', '/invoices', { customerId: customer }).expect(201)).body.id as string;
  const sell = async (productId: string, quantity: string) => {
    const id = await draft();
    await req('post', `/invoices/${id}/parts`, { productId, quantity }).expect(201);
    return id;
  };
  const issue = (id: string) => req('post', `/invoices/${id}/issue`, { sendEmail: false });

  beforeAll(async () => {
    f = await createTenantFixture({ adminA: [['A', 'ADMIN']], adminB: [['B', 'ADMIN']] });
    cookie = await f.login('adminA');
    await f.prisma.organization.update({ where: { id: f.orgs.A }, data: { legalName: 'Taller A S.L.', taxId: 'B00000000' } });
    customer = (await req('post', '/customers', { name: 'Cliente de mostrador' }).expect(201)).body.id;
    const product = async (sku: string, sellPrice: string, quantity: string) => {
      const { id } = (await req('post', '/products', { sku, name: sku, sellPrice }).expect(201)).body;
      await req('post', `/products/${id}/entries`, { quantity, unitCost: '4', idempotencyKey: randomUUID() }).expect(201);
      return id as string;
    };
    pads = await product('PAS', '30', '10');
    oil = await product('ACE', '12.50', '5.5');
  });

  afterAll(() => f.cleanup());

  it('the draft does not touch the warehouse and issuing deducts once, even if the part is on two lines or it is requested twice', async () => {
    const id = await sell(pads, '2');
    const inv = (await req('post', `/invoices/${id}/parts`, { productId: pads, quantity: '1', discountPct: '10' }).expect(201)).body;
    expect(inv.lines.map((l: { net: string; fromStock: boolean }) => [l.net, l.fromStock])).toEqual([['60.00', true], ['27.00', true]]);
    // An item typed by hand, even if it is of the part type, does not come out of anywhere.
    await req('post', `/invoices/${id}/lines`, { kind: 'PART', description: 'Pieza traída por encargo', quantity: '4', unitPrice: '5' }).expect(201);
    expect(await onHand(pads)).toBe('10');

    const results = await Promise.all([issue(id), issue(id)]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(await onHand(pads)).toBe('7');
    const [movement] = (await req('get', `/products/${pads}/movements`).expect(200)).body;
    expect(movement).toMatchObject({ type: 'CONSUME', onHandDelta: '-3', unitCost: '4', invoiceId: id, workOrderId: null });
    expect(movement.invoiceCode).toMatch(/^F\d{4}-/);
  });

  it('without stock it is not issued, says which part is missing and uses no number; two sales at once do not sell the same thing', async () => {
    const id = await sell(oil, '6');
    const before = await f.prisma.invoiceSeries.findFirst({ where: { organizationId: f.orgs.A } });
    expect((await issue(id).expect(409)).body.message).toContain('ACE');
    expect((await f.prisma.invoiceSeries.findFirst({ where: { organizationId: f.orgs.A } }))?.lastNumber).toBe(before?.lastNumber);
    expect(await onHand(oil)).toBe('5.5');
    const two = [await sell(oil, '3'), await sell(oil, '3')];
    expect((await Promise.all(two.map(issue))).map((r) => r.status).sort()).toEqual([201, 409]);
    expect(await onHand(oil)).toBe('2.5');
  });

  it('crediting: parts only come back if stated, line by line, and never more than were sold', async () => {
    const id = await draft();
    await req('post', `/invoices/${id}/parts`, { productId: pads, quantity: '2' }).expect(201);
    await req('post', `/invoices/${id}/parts`, { productId: oil, quantity: '1' }).expect(201);
    await issue(id).expect(201);
    expect([await onHand(pads), await onHand(oil)]).toEqual(['5', '1.5']);

    const kept = (await req('post', `/invoices/${id}/rectify`, { reason: 'Precio mal puesto' }).expect(201)).body;
    expect(kept.lines.map((l: { returnsToStock: boolean }) => l.returnsToStock)).toEqual([false, false]);
    await req('delete', `/invoices/${kept.id}`).expect(204);

    const back = (await req('post', `/invoices/${id}/rectify`, { reason: 'Devuelve las piezas', returnsToStock: 'true' }).expect(201)).body;
    const [padsLine, oilLine] = back.lines;
    expect([padsLine.returnsToStock, oilLine.returnsToStock]).toEqual([true, true]);
    await req('post', `/invoices/${back.id}/parts`, { productId: pads, quantity: '1' }).expect(409);
    // The oil is already open: it is credited, but does not come back.
    await req('patch', `/invoices/${back.id}/lines/${oilLine.id}/stock`, { returnsToStock: false }).expect(200);
    const line = (quantity: string) => req('patch', `/invoices/${back.id}/lines/${padsLine.id}`, { kind: 'PART', description: 'PAS', quantity, unitPrice: '30' });
    await line('-3').expect(200);
    await issue(back.id).expect(409);
    await line('-2').expect(200);
    await issue(back.id).expect(201);
    expect([await onHand(pads), await onHand(oil)]).toEqual(['7', '1.5']);
    const [movement] = (await req('get', `/products/${pads}/movements`).expect(200)).body;
    expect(movement).toMatchObject({ type: 'RETURN', onHandDelta: '2', unitCost: '4', invoiceId: back.id });
  });

  it("a work order's invoice does not deduct again what the work order fitted, nor returns it when credited", async () => {
    const vehicleId = (await req('post', '/vehicles', { customerId: customer, plate: '1234MOS', make: 'Kia', model: 'Ceed' }).expect(201)).body.id;
    const wo = (await req('post', '/work-orders', { vehicleId, complaint: 'Frenos' }).expect(201)).body.id;
    await f.prisma.workOrder.update({ where: { id: wo }, data: { status: 'APPROVED' } });
    const { parts } = (await req('post', `/work-orders/${wo}/parts`, { productId: pads, quantity: '2', idempotencyKey: randomUUID() }).expect(201)).body;
    await req('post', `/parts/${parts[0].id}/consume`, { idempotencyKey: randomUUID() }).expect(201);
    await f.prisma.workOrder.update({ where: { id: wo }, data: { status: 'COMPLETED' } });
    const stock = await onHand(pads);
    const inv = (await req('post', `/work-orders/${wo}/invoices`).expect(201)).body;
    await req('post', `/invoices/${inv.id}/parts`, { productId: pads, quantity: '1' }).expect(409);
    await issue(inv.id).expect(201);
    const rect = (await req('post', `/invoices/${inv.id}/rectify`, { reason: 'Error de importe', returnsToStock: true }).expect(201)).body;
    expect(rect.lines[0].returnsToStock).toBe(false);
    await req('patch', `/invoices/${rect.id}/lines/${rect.lines[0].id}/stock`, { returnsToStock: true }).expect(409);
    await issue(rect.id).expect(201);
    expect(await onHand(pads)).toBe(stock);
  });

  it("another workshop's part is not sold", async () => {
    const id = await draft();
    const other = await f.prisma.product.create({ data: { organizationId: f.orgs.B, sku: 'AJENO', name: 'Ajeno', sellPrice: '1', balance: { create: {} } } });
    await req('post', `/invoices/${id}/parts`, { productId: other.id, quantity: '1' }).expect(404);
  });
});
