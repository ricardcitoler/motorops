import { randomUUID } from 'node:crypto';
import { createTenantFixture } from './fixtures.js';

const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);

describe('Orders for the work order, delivery notes, supplier invoices and instalments (e2e)', () => {
  let f: Awaited<ReturnType<typeof createTenantFixture>>;
  const cookies: Record<string, string> = {};
  let supplier: string;
  let product: string;
  let customer: string;

  beforeAll(async () => {
    f = await createTenantFixture({
      jefeA: [['A', 'WORKSHOP_MANAGER']],
      contaA: [['A', 'ACCOUNTING']],
      recepA: [['A', 'RECEPTION']],
      mecA: [['A', 'MECHANIC']],
      adminB: [['B', 'ADMIN']],
    });
    for (const name of ['jefeA', 'contaA', 'recepA', 'mecA', 'adminB']) cookies[name] = await f.login(name);
    supplier = (await as('jefeA').post('/suppliers', { name: 'Recambios Norte', paymentTermsDays: 60 }).expect(201)).body.id;
    product = (await as('jefeA').post('/products', { sku: 'LAM-01', name: 'Sonda lambda', sellPrice: '90', supplierId: supplier, costPrice: '45' }).expect(201)).body.id;
    customer = (await as('recepA').post('/customers', { name: 'Logística Ejemplo' }).expect(201)).body.id;
  });

  afterAll(() => f.cleanup());

  const as = (name: string) => ({
    get: (url: string) => f.http().get(`/api/v1${url}`).set('Cookie', cookies[name]),
    post: (url: string, body: object = {}) => f.http().post(`/api/v1${url}`).set('Cookie', cookies[name]).send(body),
    patch: (url: string, body: object) => f.http().patch(`/api/v1${url}`).set('Cookie', cookies[name]).send(body),
    delete: (url: string) => f.http().delete(`/api/v1${url}`).set('Cookie', cookies[name]),
  });
  const stock = async () => (await as('jefeA').get(`/products/${product}`).expect(200)).body;
  let plate = 1000;
  const workOrder = async () => {
    const vehicleId = (await as('recepA').post('/vehicles', { customerId: customer, plate: `${plate++}BBB`, make: 'Seat', model: 'León' }).expect(201)).body.id;
    return (await as('recepA').post('/work-orders', { vehicleId, complaint: 'Testigo de motor' }).expect(201)).body.id as string;
  };

  describe('orders linked to the work order', () => {
    it('orders the part, and on receipt it is reserved for that work order', async () => {
      const ot = await workOrder();
      const po = (await as('jefeA').post(`/work-orders/${ot}/purchases`, { productId: product, quantity: '1' }).expect(201)).body;
      expect(po).toMatchObject({ status: 'DRAFT', supplierId: supplier });
      expect(po.lines).toEqual([expect.objectContaining({ quantity: '1', unitCost: '45', workOrderId: ot })]);
      // Another request adds to the same line; what is ordered for the warehouse goes on its own.
      const again = (await as('jefeA').post(`/work-orders/${ot}/purchases`, { productId: product, quantity: '1' }).expect(201)).body;
      expect(again.id).toBe(po.id);
      expect(again.lines).toHaveLength(1);
      const order = (await as('jefeA').post(`/purchase-orders/${po.id}/lines`, { productId: product, quantity: '3', unitCost: '45' }).expect(201)).body;
      await as('jefeA').post(`/purchase-orders/${po.id}/lines`, { productId: product, quantity: '1', unitCost: '45' }).expect(409);
      await as('jefeA').post(`/purchase-orders/${po.id}/lines`, { productId: product, quantity: '1', unitCost: '45', workOrderId: ot }).expect(409);

      const ordered = (await as('jefeA').get(`/work-orders/${ot}/parts`).expect(200)).body.ordered;
      expect(ordered).toEqual([expect.objectContaining({ sku: 'LAM-01', quantity: '2', received: '0', purchaseOrderStatus: 'DRAFT' })]);
      expect(ordered[0]).not.toHaveProperty('unitCost');

      await as('jefeA').post(`/purchase-orders/${po.id}/send`).expect(200);
      const lines = order.lines.map((l: { id: string; quantity: string }) => ({ lineId: l.id, quantity: l.quantity }));
      const receipt = { lines, reference: 'ALB-100', idempotencyKey: randomUUID() };
      await as('jefeA').post(`/purchase-orders/${po.id}/receipts`, receipt).expect(200);
      await as('jefeA').post(`/purchase-orders/${po.id}/receipts`, receipt).expect(200);
      expect(await stock()).toMatchObject({ onHand: '5', reserved: '2' });
      const parts = (await as('jefeA').get(`/work-orders/${ot}/parts`).expect(200)).body;
      expect(parts.parts).toEqual([expect.objectContaining({ sku: 'LAM-01', quantity: '2' })]);
      expect(parts.ordered[0].received).toBe('2');
    });

    it('without a usual supplier one must be chosen; the mechanic and another workshop do not order', async () => {
      const ot = await workOrder();
      const loose = (await as('jefeA').post('/products', { sku: 'SIN-PRO', name: 'Sin proveedor', sellPrice: '1' }).expect(201)).body.id;
      await as('jefeA').post(`/work-orders/${ot}/purchases`, { productId: loose, quantity: '1' }).expect(422);
      await as('jefeA').post(`/work-orders/${ot}/purchases`, { productId: loose, quantity: '1', supplierId: supplier }).expect(201);
      await as('mecA').post(`/work-orders/${ot}/purchases`, { productId: product, quantity: '1' }).expect(403);
      await as('adminB').post(`/work-orders/${ot}/purchases`, { productId: product, quantity: '1' }).expect(404);
    });

    it('if the work order is closed earlier, what is received stays free in the warehouse', async () => {
      const ot = await workOrder();
      const po = (await as('jefeA').post(`/work-orders/${ot}/purchases`, { productId: product, quantity: '1' }).expect(201)).body;
      await as('jefeA').post(`/purchase-orders/${po.id}/send`).expect(200);
      await as('jefeA').post(`/work-orders/${ot}/transitions`, { to: 'CANCELLED', reason: 'El cliente no quiere' }).expect((r) => expect(r.status).toBeLessThan(300));
      const before = await stock();
      const line = po.lines.find((l: { workOrderId: string }) => l.workOrderId === ot);
      await as('jefeA').post(`/purchase-orders/${po.id}/receipts`, { lines: [{ lineId: line.id, quantity: '1' }], idempotencyKey: randomUUID() }).expect(200);
      expect(await stock()).toMatchObject({ onHand: String(Number(before.onHand) + 1), reserved: before.reserved });
      await as('jefeA').post(`/work-orders/${ot}/purchases`, { productId: product, quantity: '1' }).expect(409);
    });
  });

  describe('delivery notes', () => {
    it('receiving creates its own; without an order, it comes in with its lines only once', async () => {
      const [fromOrder] = (await as('contaA').get('/delivery-notes?q=ALB-100').expect(200)).body.items;
      expect(fromOrder).toMatchObject({ reference: 'ALB-100', supplierId: supplier, lineCount: 2, total: '225.00', invoice: null });
      expect((await as('contaA').get(`/delivery-notes/${fromOrder.id}`).expect(200)).body.lines[0].purchaseOrder.code).toMatch(/^PC-/);

      const before = await stock();
      const body = { supplierId: supplier, reference: 'ALB-200', receivedOn: day(-3), lines: [{ productId: product, quantity: '2', unitCost: '40' }], idempotencyKey: randomUUID() };
      const note = (await as('jefeA').post('/delivery-notes', body).expect(201)).body;
      expect(note).toMatchObject({ reference: 'ALB-200', receivedOn: day(-3), total: '80.00' });
      expect((await as('jefeA').post('/delivery-notes', body).expect(201)).body.id).toBe(note.id);
      expect((await stock()).onHand).toBe(String(Number(before.onHand) + 2));
      // Same number from the same supplier: neither another delivery note nor more stock.
      await as('jefeA').post('/delivery-notes', { ...body, idempotencyKey: randomUUID() }).expect(409);
      expect((await stock()).onHand).toBe(String(Number(before.onHand) + 2));
      expect((await as('jefeA').patch(`/delivery-notes/${note.id}`, { reference: 'ALB-201' }).expect(200)).body).toMatchObject({ reference: 'ALB-201', receivedOn: day(-3) });
      expect((await as('jefeA').get(`/delivery-notes?from=${day(-4)}T12:00:00Z&to=${day(-2)}T12:00:00Z`).expect(200)).body.total).toBeGreaterThan(0);

      await as('contaA').post('/delivery-notes', { ...body, reference: 'X', idempotencyKey: randomUUID() }).expect(403);
      await as('mecA').get('/delivery-notes').expect(403);
      await as('adminB').get(`/delivery-notes/${note.id}`).expect(404);
      await as('adminB').post('/delivery-notes', { ...body, idempotencyKey: randomUUID() }).expect(404);
    });
  });

  describe('supplier invoices', () => {
    const find = async (q: string) => (await as('contaA').get(`/delivery-notes?q=${q}`).expect(200)).body.items[0].id as string;

    it('from the delivery notes to the last payment', async () => {
      const summary = async () => (await as('contaA').get('/supplier-invoices/summary').expect(200)).body;
      const { uninvoicedNotes } = await summary();
      let inv = (await as('contaA').post('/supplier-invoices', { supplierId: supplier, number: 'FN-1', issueDate: day(-70) }).expect(201)).body;
      // It falls due with the supplier's term (60 days).
      expect(inv).toMatchObject({ status: 'DRAFT', dueDate: day(-10), total: '0.00', paymentStatus: null });
      await as('contaA').post('/supplier-invoices', { supplierId: supplier, number: 'FN-1', issueDate: day(0) }).expect(409);
      await as('contaA').post('/supplier-invoices', { supplierId: supplier, number: 'FN-0', issueDate: day(0), dueDate: day(-1) }).expect(400);
      await as('contaA').post(`/supplier-invoices/${inv.id}/post`).expect(422);

      const note = await find('ALB-201');
      inv = (await as('contaA').post(`/supplier-invoices/${inv.id}/delivery-notes`, { deliveryNoteId: note }).expect(201)).body;
      expect(inv).toMatchObject({ subtotal: '80.00', taxTotal: '16.80', total: '96.80' });
      expect(inv.lines[0]).toMatchObject({ concept: 'Albarán ALB-201', deliveryNote: { id: note, total: '80.00' } });
      await as('contaA').post(`/supplier-invoices/${inv.id}/delivery-notes`, { deliveryNoteId: note }).expect(409);
      expect((await summary()).uninvoicedNotes).toBe(uninvoicedNotes - 1);
      expect((await as('contaA').get('/delivery-notes?uninvoiced=true&q=ALB-201').expect(200)).body.total).toBe(0);
      // An invoiced delivery note does not accept more goods.
      await as('jefeA').post('/delivery-notes', { supplierId: supplier, reference: 'ALB-201', lines: [{ productId: product, quantity: '1', unitCost: '1' }], idempotencyKey: randomUUID() }).expect(409);

      inv = (await as('contaA').post(`/supplier-invoices/${inv.id}/lines`, { concept: 'Portes', base: '10', taxRate: '21', tax: '2.11' }).expect(201)).body;
      expect(inv.total).toBe('108.91');
      await as('contaA').post(`/supplier-invoices/${inv.id}/lines`, { concept: 'Mal', base: '10', taxRate: '21', tax: '9' }).expect(400);
      inv = (await as('contaA').patch(`/supplier-invoices/${inv.id}/lines/${inv.lines[1].id}`, { concept: 'Descuento', base: '-10', taxRate: '21' }).expect(200)).body;
      expect(inv.total).toBe('84.70');

      const pay = (amount: string, idempotencyKey = randomUUID()) => as('contaA').post(`/supplier-invoices/${inv.id}/payments`, { amount, method: 'TRANSFER', idempotencyKey });
      await pay('10').expect(409);
      inv = (await as('contaA').post(`/supplier-invoices/${inv.id}/post`).expect(200)).body;
      expect(inv).toMatchObject({ status: 'POSTED', paymentStatus: 'PENDING', overdue: true });
      expect(await summary()).toMatchObject({ pending: '84.70', overdue: '84.70', overdueCount: 1 });
      await as('contaA').patch(`/supplier-invoices/${inv.id}`, { number: 'FN-2', issueDate: day(0) }).expect(409);
      await as('contaA').delete(`/supplier-invoices/${inv.id}`).expect(409);

      const key = randomUUID();
      await pay('50', key).expect(201);
      expect((await pay('50', key).expect(201)).body).toMatchObject({ paid: '50.00', balance: '34.70', paymentStatus: 'PARTIAL' });
      await as('contaA').post(`/supplier-invoices/${inv.id}/reopen`).expect(409);
      await pay('34.71').expect(409);
      // Two simultaneous payments of the remainder: only one gets in.
      const both = await Promise.all([pay('34.70'), pay('34.70')]);
      expect(both.map((r) => r.status).sort((a, b) => a - b)).toEqual([201, 409]);
      expect((await as('contaA').get(`/supplier-invoices/${inv.id}`).expect(200)).body).toMatchObject({ balance: '0.00', paymentStatus: 'PAID', overdue: false });
      expect((await as('contaA').get('/supplier-invoices?pending=true').expect(200)).body.total).toBe(0);
    });

    it('reopening, releasing a delivery note and deleting the draft', async () => {
      const id = (await as('contaA').post('/supplier-invoices', { supplierId: supplier, number: 'FN-3', issueDate: day(0) }).expect(201)).body.id;
      const note = await find('ALB-100');
      await as('contaA').post(`/supplier-invoices/${id}/delivery-notes`, { deliveryNoteId: note }).expect(201);
      await as('contaA').post(`/supplier-invoices/${id}/post`).expect(200);
      const open = (await as('contaA').post(`/supplier-invoices/${id}/reopen`).expect(200)).body;
      expect((await as('contaA').delete(`/supplier-invoices/${id}/lines/${open.lines[0].id}`).expect(200)).body).toMatchObject({ total: '0.00', lines: [] });
      await as('contaA').post(`/supplier-invoices/${id}/delivery-notes`, { deliveryNoteId: note }).expect(201);
      await as('contaA').delete(`/supplier-invoices/${id}`).expect(204);
      expect((await as('contaA').get(`/delivery-notes/${note}`).expect(200)).body.invoice).toBeNull();
    });

    it('only the office manages them, and neither workshops nor suppliers cross', async () => {
      const id = (await as('contaA').post('/supplier-invoices', { supplierId: supplier, number: 'FN-4', issueDate: day(0) }).expect(201)).body.id;
      await as('jefeA').get(`/supplier-invoices/${id}`).expect(200);
      await as('jefeA').post('/supplier-invoices', { supplierId: supplier, number: 'FN-5', issueDate: day(0) }).expect(403);
      await as('recepA').get('/supplier-invoices').expect(403);
      await as('adminB').get(`/supplier-invoices/${id}`).expect(404);
      await as('adminB').post(`/supplier-invoices/${id}/lines`, { concept: 'X', base: '1', taxRate: '0' }).expect(404);
      const other = (await as('jefeA').post('/suppliers', { name: 'Otro proveedor' }).expect(201)).body.id;
      const foreign = (await as('contaA').post('/supplier-invoices', { supplierId: other, number: 'FN-4', issueDate: day(0) }).expect(201)).body.id;
      await as('contaA').post(`/supplier-invoices/${foreign}/delivery-notes`, { deliveryNoteId: await find('ALB-100') }).expect(422);
      const supplierB = (await as('adminB').post('/suppliers', { name: 'De B' }).expect(201)).body.id;
      const inB = (await as('adminB').post('/supplier-invoices', { supplierId: supplierB, number: '1', issueDate: day(0) }).expect(201)).body.id;
      await as('adminB').post(`/supplier-invoices/${inB}/delivery-notes`, { deliveryNoteId: await find('ALB-100') }).expect(404);
    });
  });

  describe('instalments of machinery contracts', () => {
    let code = 0;
    const active = async (body: object) => {
      const machineId = (await as('jefeA').post('/fleet/machines', { code: `CE-${++code}`, category: 'FORKLIFT', make: 'Linde', model: 'E20' }).expect(201)).body.id;
      const id = (await as('recepA').post('/fleet/contracts', { machineId, customerId: customer, ...body }).expect(201)).body.id;
      await as('contaA').post(`/fleet/contracts/${id}/activate`).expect(200);
      return id as string;
    };
    const due = async (id: string) => (await as('contaA').get(`/contract-installments?contractId=${id}`).expect(200)).body;

    it('invoices each instalment only once and as a draft', async () => {
      const id = await active({ type: 'RENTAL', startDate: day(-20), endDate: day(-1), amount: '60', billingPeriod: 'DAY' });
      const [q] = await due(id);
      expect(q).toMatchObject({ start: day(-20), end: day(-1), units: 20, amount: '1200.00' });
      await as('recepA').get('/contract-installments').expect((r) => expect([200, 403]).toContain(r.status));
      await as('mecA').get('/contract-installments').expect(403);
      await as('adminB').post('/contract-installments/invoices', { contractId: id, start: q.start }).expect(404);

      const bill = () => as('contaA').post('/contract-installments/invoices', { contractId: id, start: q.start });
      const both = await Promise.all([bill(), bill()]);
      expect(both.map((r) => r.status).sort((a, b) => a - b)).toEqual([201, 409]);
      const invoiceId = both.find((r) => r.status === 201)!.body.id;
      const invoice = (await as('contaA').get(`/invoices/${invoiceId}`).expect(200)).body;
      expect(invoice).toMatchObject({ status: 'DRAFT', total: '1452.00', installment: { contractId: id, start: q.start, end: q.end } });
      expect(invoice.lines[0].description).toContain('Alquiler de CE-');
      expect(await due(id)).toEqual([]);
      expect((await as('contaA').get(`/invoices?fleetContractId=${id}`).expect(200)).body.total).toBe(1);

      // A deleted draft leaves the instalment pending again.
      await as('contaA').delete(`/invoices/${invoiceId}`).expect(204);
      expect(await due(id)).toHaveLength(1);
      const { body } = await bill().expect(201);
      await as('contaA').post(`/invoices/${body.id}/issue`).expect(201);
      expect(await due(id)).toEqual([]);
    });

    it('the credit note keeps the contract; those of a finance company are not proposed and "invoice all" creates the missing ones', async () => {
      const financed = await active({ type: 'LEASING', startDate: day(-40), endDate: day(400), amount: '500', billingPeriod: 'MONTH', financeCompany: 'Banco Ejemplo' });
      expect(await due(financed)).toEqual([]);
      const renting = await active({ type: 'RENTING', startDate: day(-40), endDate: day(400), amount: '700', billingPeriod: 'MONTH' });
      const skipped = await active({ type: 'RENTING', startDate: day(-40), endDate: day(400), amount: '700', billingPeriod: 'MONTH', billingFrom: day(1) });
      expect(await due(renting)).toHaveLength(2);
      expect(await due(skipped)).toEqual([]);
      expect((await as('contaA').patch(`/fleet/contracts/${skipped}`, { billingFrom: null }).expect(200)).body.billingFrom).toBeNull();
      expect(await due(skipped)).toHaveLength(2);
      expect((await as('contaA').post('/contract-installments/invoices/all').expect(200)).body.created).toBe(4);
      expect((await as('contaA').post('/contract-installments/invoices/all').expect(200)).body.created).toBe(0);

      const [first] = (await as('contaA').get(`/invoices?fleetContractId=${renting}`).expect(200)).body.items;
      await as('contaA').post(`/invoices/${first.id}/issue`).expect(201);
      const rect = (await as('contaA').post(`/invoices/${first.id}/rectify`, { reason: 'Importe equivocado' }).expect(201)).body;
      expect(rect.installment).toMatchObject({ contractId: renting });
    });
  });

  describe('returns to the supplier', () => {
    const newProduct = async (sku: string) => (await as('jefeA').post('/products', { sku, name: `Pieza ${sku}`, sellPrice: '90' }).expect(201)).body.id as string;
    const receive = async (lines: object[], reference?: string) =>
      (await as('jefeA').post('/delivery-notes', { supplierId: supplier, reference, lines, idempotencyKey: randomUUID() }).expect(201)).body;
    const balance = async (id: string) => {
      const { onHand, avgCost } = (await as('jefeA').get(`/products/${id}`).expect(200)).body;
      return [Number(onHand), Number(avgCost)];
    };

    it("leaves the warehouse at the cost it came in at, only once, and subtracts on the supplier's invoice", async () => {
      const id = await newProduct('DEV-01');
      await receive([{ productId: id, quantity: '10', unitCost: '1' }]);
      const note = await receive([{ productId: id, quantity: '10', unitCost: '5' }], 'DEV-100');
      expect(await balance(id)).toEqual([20, 3]);
      const lines = [{ movementId: note.lines[0].id, quantity: '4' }];
      const body = { lines, reason: 'Llegaron rotas', idempotencyKey: randomUUID() };
      const back = (await as('jefeA').post(`/delivery-notes/${note.id}/returns`, body).expect(201)).body;
      expect(back).toMatchObject({ total: '-20.00', notes: 'Llegaron rotas', returnOf: { id: note.id, code: note.code }, invoice: null });
      expect(back.code).toMatch(/^DV-/);
      expect(back.lines).toMatchObject([{ quantity: '-4', unitCost: '5', returnable: '0' }]);
      expect((await as('jefeA').post(`/delivery-notes/${note.id}/returns`, body).expect(201)).body.id).toBe(back.id);
      // 20 × 3 − 4 × 5 = 40, over the 16 that are left.
      expect(await balance(id)).toEqual([16, 2.5]);
      expect((await as('jefeA').get(`/delivery-notes/${note.id}`).expect(200)).body).toMatchObject({ total: '50.00', lines: [{ returnable: '6' }], returns: [{ id: back.id, code: back.code }] });
      expect((await as('jefeA').get(`/delivery-notes?q=${back.code}`).expect(200)).body.items).toMatchObject([{ id: back.id }]);

      const pdf = await as('jefeA').get(`/delivery-notes/${back.id}/pdf`).buffer(true).expect(200).expect('content-type', 'application/pdf');
      expect(pdf.body.subarray(0, 4).toString()).toBe('%PDF');
      await as('jefeA').get(`/delivery-notes/${note.id}/pdf`).expect(404);

      const invoice = (await as('contaA').post('/supplier-invoices', { supplierId: supplier, number: 'DEV-F1', issueDate: day(0) }).expect(201)).body.id;
      await as('contaA').post(`/supplier-invoices/${invoice}/delivery-notes`, { deliveryNoteId: back.id }).expect(201);
      await as('contaA').post(`/supplier-invoices/${invoice}/post`).expect(422);
      const both = (await as('contaA').post(`/supplier-invoices/${invoice}/delivery-notes`, { deliveryNoteId: note.id }).expect(201)).body;
      expect(both).toMatchObject({ subtotal: '30.00', total: '36.30' });
      expect(both.lines[0].concept).toBe(`Devolución ${back.code}`);
    });

    it('does not exceed what arrived even if requested at once, nor touch what is reserved', async () => {
      const id = await newProduct('DEV-02');
      await receive([{ productId: id, quantity: '10', unitCost: '2' }]);
      const note = await receive([{ productId: id, quantity: '5', unitCost: '2' }]);
      const back = (quantity: string, who = 'jefeA', noteId = note.id) =>
        as(who).post(`/delivery-notes/${noteId}/returns`, { lines: [{ movementId: note.lines[0].id, quantity }], reason: 'Sobran', idempotencyKey: randomUUID() });
      await back('5.5').expect(409);
      expect((await Promise.all([back('3'), back('3')])).map((r) => r.status).sort((a, b) => a - b)).toEqual([201, 409]);
      expect(await balance(id)).toEqual([12, 2]);
      const ot = await workOrder();
      await as('jefeA').post(`/work-orders/${ot}/parts`, { productId: id, quantity: '11', idempotencyKey: randomUUID() }).expect(201);
      expect((await back('2').expect(409)).body.message).toContain('quedan 1 disponibles');

      await back('1', 'recepA').expect(403);
      await back('1', 'adminB').expect(404);
      const [done] = (await as('jefeA').get(`/delivery-notes/${note.id}`).expect(200)).body.returns;
      await back('1', 'jefeA', done.id).expect(422);
      const other = await receive([{ productId: id, quantity: '1', unitCost: '2' }]);
      await back('1', 'jefeA', other.id).expect(404);
    });

    it('if removing what was returned would make the average cost negative, it does not change it', async () => {
      const id = await newProduct('DEV-03');
      await receive([{ productId: id, quantity: '10', unitCost: '1' }]);
      const note = await receive([{ productId: id, quantity: '10', unitCost: '5' }]);
      await as('jefeA').post(`/products/${id}/adjustments`, { quantity: '-8', reason: 'Recuento', idempotencyKey: randomUUID() }).expect(201);
      await as('jefeA').post(`/delivery-notes/${note.id}/returns`, { lines: [{ movementId: note.lines[0].id, quantity: '10' }], reason: 'Sobran', idempotencyKey: randomUUID() }).expect(201);
      expect(await balance(id)).toEqual([2, 3]);
    });
  });
});
