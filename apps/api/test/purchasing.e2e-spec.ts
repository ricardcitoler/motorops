import { randomUUID } from 'node:crypto';
import { inflateSync } from 'node:zlib';
import { createTenantFixture } from './fixtures.js';

describe('Purchasing (e2e)', () => {
  let f: Awaited<ReturnType<typeof createTenantFixture>>;
  const cookies: Record<string, string> = {};

  beforeAll(async () => {
    f = await createTenantFixture({
      jefeA: [['A', 'WORKSHOP_MANAGER']],
      contaA: [['A', 'ACCOUNTING']],
      mecA: [['A', 'MECHANIC']],
      adminB: [['B', 'ADMIN']],
    });
    for (const name of ['jefeA', 'contaA', 'mecA', 'adminB']) cookies[name] = await f.login(name);
  });

  afterAll(() => f.cleanup());

  const as = (name: string) => ({
    get: (url: string) => f.http().get(`/api/v1${url}`).set('Cookie', cookies[name]),
    post: (url: string, body: object = {}) => f.http().post(`/api/v1${url}`).set('Cookie', cookies[name]).send(body),
    patch: (url: string, body: object) => f.http().patch(`/api/v1${url}`).set('Cookie', cookies[name]).send(body),
    delete: (url: string) => f.http().delete(`/api/v1${url}`).set('Cookie', cookies[name]),
  });
  const product = async (id: string) => (await as('jefeA').get(`/products/${id}`).expect(200)).body;

  it('suppliers: creating, permissions and isolation between workshops', async () => {
    const s = (await as('jefeA').post('/suppliers', { name: 'Recambios Norte', email: '', leadTimeDays: 2 }).expect(201)).body;
    expect(s).toMatchObject({ name: 'Recambios Norte', email: null, leadTimeDays: 2, active: true });
    await as('jefeA').post('/suppliers', { name: 'recambios norte' }).expect(409);
    await as('jefeA').post('/suppliers', { name: 'Con NIF', taxId: 'b12345678' }).expect(201);
    expect((await as('jefeA').post('/suppliers', { name: 'Otro con NIF', taxId: 'B12345678' }).expect(409)).body.message).toBe('Ya hay un proveedor con ese NIF/CIF');
    await as('jefeA').post('/suppliers', { name: 'Mal', email: 'no-es-email' }).expect(400);
    await as('contaA').get(`/suppliers/${s.id}`).expect(200);
    await as('contaA').post('/suppliers', { name: 'X' }).expect(403);
    await as('mecA').get('/suppliers').expect(403);
    await as('adminB').get(`/suppliers/${s.id}`).expect(404);
    await as('adminB').post('/purchase-orders', { supplierId: s.id }).expect(404);
  });

  it('order by email: PDF attached, a single sending per action and resending', async () => {
    const supplier = (await as('jefeA').post('/suppliers', { name: 'Proveedor con email', email: 'pedidos@proveedor.example' }).expect(201)).body.id;
    const part = (await as('jefeA').post('/products', { sku: 'COR-01', name: 'Correa', manufacturerRef: '6PK1070', sellPrice: '20' }).expect(201)).body.id;
    const id = (await as('jefeA').post('/purchase-orders', { supplierId: supplier, notes: 'Regatear el precio' }).expect(201)).body.id;
    const mail = { to: 'pedidos@proveedor.example', message: 'Hola, va el pedido.', idempotencyKey: randomUUID() };
    const deliveries = () => f.prisma.messageDelivery.findMany({ where: { organizationId: f.orgs.A, purchaseOrderId: id } });

    await as('jefeA').post(`/purchase-orders/${id}/email`, mail).expect(422); // without lines: it neither changes nor sends anything
    expect((await as('jefeA').get(`/purchase-orders/${id}`)).body.status).toBe('DRAFT');
    await as('jefeA').post(`/purchase-orders/${id}/lines`, { productId: part, quantity: '3', unitCost: '4.5' }).expect(201);
    await as('contaA').post(`/purchase-orders/${id}/email`, mail).expect(403);
    await as('adminB').post(`/purchase-orders/${id}/email`, mail).expect(404);
    await as('adminB').get(`/purchase-orders/${id}/pdf`).expect(404);
    await as('jefeA').post(`/purchase-orders/${id}/email`, { ...mail, to: 'no-es-email' }).expect(400);
    expect(await deliveries()).toHaveLength(0);

    // Two simultaneous presses with the same key: a single email.
    const both = await Promise.all([1, 2].map(() => as('jefeA').post(`/purchase-orders/${id}/email`, mail)));
    expect(both.map((r) => r.status)).toEqual([200, 200]);
    expect(both[0].body).toMatchObject({ status: 'SENT', emails: [{ to: mail.to }] });
    const [sent, ...others] = await deliveries();
    expect(others).toHaveLength(0);
    expect(sent).toMatchObject({ channel: 'EMAIL', type: 'PURCHASE_ORDER', customerId: null, body: mail.message, attachments: [{ type: 'PURCHASE_ORDER_PDF' }] });
    const { pdf } = await f.prisma.purchaseOrder.findUniqueOrThrow({ where: { id } });
    const text = pdfText(Buffer.from(pdf!));
    expect(text).toContain('6PK1070');
    expect(text).toContain('13,50');
    expect(text).not.toContain('Regatear');
    expect((await as('contaA').get(`/purchase-orders/${id}/pdf`).expect(200)).headers['content-type']).toBe('application/pdf');

    // Resending it (they got the address wrong) is another email; once cancelled, no more.
    const again = (await as('jefeA').post(`/purchase-orders/${id}/email`, { ...mail, to: 'otra@proveedor.example', idempotencyKey: randomUUID() }).expect(200)).body;
    expect(again.emails.map((e: { to: string }) => e.to)).toEqual(['otra@proveedor.example', mail.to]);
    await as('jefeA').post(`/purchase-orders/${id}/cancel`).expect(200);
    await as('jefeA').post(`/purchase-orders/${id}/email`, { ...mail, idempotencyKey: randomUUID() }).expect(409);
  });

  it("order: low stock, sending, partial and full receipt at the order's cost", async () => {
    const supplier = (await as('jefeA').post('/suppliers', { name: 'Distribuciones Sur' }).expect(201)).body.id;
    const other = (await as('jefeA').post('/suppliers', { name: 'Otro Proveedor E2E' }).expect(201)).body.id;
    const filter = (await as('jefeA')
      .post('/products', { sku: 'FIL-01', name: 'Filtro aceite', sellPrice: '15', minStock: '4', brand: 'Mann-Filter', supplierId: supplier })
      .expect(201)).body.id;
    const pads = (await as('jefeA')
      .post('/products', { sku: 'PAS-01', name: 'Pastillas', sellPrice: '40', minStock: '2', brand: 'Brembo', supplierId: other })
      .expect(201)).body.id;
    await as('jefeA').post(`/products/${filter}/entries`, { quantity: '1', unitCost: '5', idempotencyKey: randomUUID() }).expect(201);

    const po = (await as('jefeA').post('/purchase-orders', { supplierId: supplier }).expect(201)).body;
    expect(po).toMatchObject({ status: 'DRAFT', lineCount: 0, total: '0.00' });
    expect(po.code).toMatch(/^PC-\d{5}$/);
    await as('jefeA').post(`/purchase-orders/${po.id}/send`).expect(422);

    // Minimum 4, available 1: it orders up to 8 → 7, at the average cost. The pads are from another supplier.
    let order = (await as('jefeA').post(`/purchase-orders/${po.id}/low-stock`).expect(201)).body;
    expect(order.lines).toHaveLength(1);
    expect(order.lines[0]).toMatchObject({ productId: filter, quantity: '7', received: '0', unitCost: '5' });
    order = (await as('jefeA').post(`/purchase-orders/${po.id}/low-stock`).expect(201)).body;
    expect(order.lines).toHaveLength(1);

    order = (await as('jefeA').post(`/purchase-orders/${po.id}/lines`, { productId: pads, quantity: '2', unitCost: '18.5' }).expect(201)).body;
    expect((await as('jefeA').post(`/purchase-orders/${po.id}/lines`, { productId: pads, quantity: '1', unitCost: '1' }).expect(409)).body.message).toMatch(/ya está en el pedido/);
    const tmpProduct = (await as('jefeA').post('/products', { sku: 'TMP-01', name: 'Temporal', sellPrice: '1' }).expect(201)).body.id;
    const tmp = (await as('jefeA').post(`/purchase-orders/${po.id}/lines`, { productId: tmpProduct, quantity: '1', unitCost: '1' }).expect(201)).body.lines.at(-1).id;
    order = (await as('jefeA').delete(`/purchase-orders/${po.id}/lines/${tmp}`).expect(200)).body;
    expect(order).toMatchObject({ lineCount: 2, total: '72.00' });
    const [filterLine, padsLine] = order.lines;

    await as('contaA').post(`/purchase-orders/${po.id}/send`).expect(403);
    await as('jefeA').post(`/purchase-orders/${po.id}/receipts`, { lines: [{ lineId: filterLine.id, quantity: '1' }], idempotencyKey: randomUUID() }).expect(409);
    expect((await as('jefeA').post(`/purchase-orders/${po.id}/send`).expect(200)).body.status).toBe('SENT');
    await as('jefeA').post(`/purchase-orders/${po.id}/lines`, { productId: pads, quantity: '1', unitCost: '1' }).expect(409);

    // Partial receipt; the retry with the same key does not duplicate the stock.
    const key = randomUUID();
    const partial = { lines: [{ lineId: filterLine.id, quantity: '3' }], idempotencyKey: key };
    expect((await as('jefeA').post(`/purchase-orders/${po.id}/receipts`, partial).expect(200)).body.status).toBe('PARTIAL');
    await as('jefeA').post(`/purchase-orders/${po.id}/receipts`, partial).expect(200);
    expect(await product(filter)).toMatchObject({ onHand: '4', avgCost: '5' });

    // No more than ordered can be received, nor a line from another order.
    await as('jefeA').post(`/purchase-orders/${po.id}/receipts`, { lines: [{ lineId: filterLine.id, quantity: '5' }], idempotencyKey: randomUUID() }).expect(409);
    await as('jefeA').post(`/purchase-orders/${po.id}/receipts`, { lines: [{ lineId: randomUUID(), quantity: '1' }], idempotencyKey: randomUUID() }).expect(404);
    await as('jefeA').post(`/purchase-orders/${po.id}/cancel`).expect(409);

    const done = (await as('jefeA').post(`/purchase-orders/${po.id}/receipts`, {
      lines: [{ lineId: filterLine.id, quantity: '4' }, { lineId: padsLine.id, quantity: '2' }],
      idempotencyKey: randomUUID(),
    }).expect(200)).body;
    expect(done.status).toBe('RECEIVED');
    expect(done.lines.map((l: { received: string }) => l.received)).toEqual(['7', '2']);
    expect(await product(pads)).toMatchObject({ onHand: '2', avgCost: '18.5' });

    const movements = (await as('jefeA').get(`/products/${pads}/movements`).expect(200)).body;
    expect(movements[0]).toMatchObject({ type: 'ENTRY', onHandDelta: '2', reason: `Pedido ${po.code}` });
    expect((await as('contaA').get('/purchase-orders?open=true').expect(200)).body.items.map((o: { id: string }) => o.id)).not.toContain(po.id);
  });

  it('an unreceived order is cancelled', async () => {
    const supplier = (await as('jefeA').post('/suppliers', { name: 'Anulaciones SL' }).expect(201)).body.id;
    const po = (await as('jefeA').post('/purchase-orders', { supplierId: supplier }).expect(201)).body.id;
    expect((await as('jefeA').post(`/purchase-orders/${po}/cancel`).expect(200)).body.status).toBe('CANCELLED');
    await as('jefeA').post(`/purchase-orders/${po}/cancel`).expect(409);
  });
});

/** Text of a pdfkit PDF: decompresses its streams and joins the hexadecimal strings of each TJ. */
function pdfText(pdf: Buffer) {
  const raw = pdf.toString('latin1');
  let out = '';
  for (const m of raw.matchAll(/stream\r?\n([\s\S]*?)\r?\nendstream/g)) {
    let content: string;
    try {
      content = inflateSync(Buffer.from(m[1], 'latin1')).toString('latin1');
    } catch {
      continue; // a stream that is not text
    }
    for (const line of content.split('\n')) out += [...line.matchAll(/<([0-9a-f]+)>/g)].map((h) => Buffer.from(h[1], 'hex').toString('latin1')).join('') + ' ';
  }
  return out;
}
