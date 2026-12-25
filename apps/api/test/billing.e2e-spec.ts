import { randomUUID } from 'node:crypto';
import { createTenantFixture } from './fixtures.js';

describe('Quotes, invoices and payments (e2e)', () => {
  let f: Awaited<ReturnType<typeof createTenantFixture>>;
  const cookies: Record<string, string> = {};
  let wo: string;
  let quoteV1: string;
  let invoice: string;
  const year = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid', year: 'numeric' }).format(new Date());

  const as = (name: string) => ({
    get: (url: string) => f.http().get(`/api/v1${url}`).set('Cookie', cookies[name]),
    post: (url: string, body: object = {}) => f.http().post(`/api/v1${url}`).set('Cookie', cookies[name]).send(body),
    delete: (url: string) => f.http().delete(`/api/v1${url}`).set('Cookie', cookies[name]),
  });
  const key = () => randomUUID();
  const setStatus = (id: string, status: 'COMPLETED' | 'IN_PROGRESS') => f.prisma.workOrder.update({ where: { id }, data: { status } });

  async function newWorkOrder(plate: string) {
    const customer = (await as('recepA').post('/customers', { name: `Cliente ${plate}`, email: `${plate.toLowerCase()}@clientes.test`, taxId: `B${plate}` }).expect(201)).body.id;
    const vehicle = (await as('recepA').post('/vehicles', { customerId: customer, plate, make: 'Kia', model: 'Ceed' }).expect(201)).body.id;
    return (await as('recepA').post('/work-orders', { vehicleId: vehicle, complaint: 'Facturación' }).expect(201)).body.id as string;
  }

  beforeAll(async () => {
    f = await createTenantFixture({
      recepA: [['A', 'RECEPTION']],
      jefeA: [['A', 'WORKSHOP_MANAGER']],
      mecA: [['A', 'MECHANIC']],
      contaA: [['A', 'ACCOUNTING']],
      adminB: [['B', 'ADMIN']],
    });
    for (const name of ['recepA', 'jefeA', 'mecA', 'contaA', 'adminB']) cookies[name] = await f.login(name);
    await f.prisma.organization.update({ where: { id: f.orgs.A }, data: { legalName: 'Taller A S.L.', taxId: 'B00000000', address: 'Calle Falsa 1' } });

    // Work order from the spec: 3 h × €45 + a €140 part (cost €85).
    wo = await newWorkOrder('8888FAC');
    await as('recepA').post(`/work-orders/${wo}/transitions`, { to: 'DIAGNOSIS' }).expect(201);
    await as('jefeA').post(`/work-orders/${wo}/tasks`, { description: 'Sustituir embrague', estimatedMinutes: 180 }).expect(201);
    const product = (await as('jefeA').post('/products', { sku: 'EMB-01', name: 'Kit de embrague', sellPrice: '140' }).expect(201)).body.id;
    await as('jefeA').post(`/products/${product}/entries`, { quantity: '1', unitCost: '85', idempotencyKey: key() }).expect(201);
    await as('jefeA').post(`/work-orders/${wo}/parts`, { productId: product, quantity: '1', idempotencyKey: key() }).expect(201);
    await as('jefeA').post(`/work-orders/${wo}/transitions`, { to: 'PENDING_APPROVAL' }).expect(201);
  });

  afterAll(() => f.cleanup());

  it("quote from the work order with the spec example's totals; the mechanic does not see amounts", async () => {
    await as('mecA').get(`/work-orders/${wo}/billing`).expect(403);
    const quote = (await as('recepA').post(`/work-orders/${wo}/quotes`).expect(201)).body;
    quoteV1 = quote.id;
    expect(quote).toMatchObject({ version: 1, status: 'DRAFT', subtotal: '275.00', taxTotal: '57.75', total: '332.75' });
    expect(quote.lines.map((l: { kind: string; quantity: string }) => [l.kind, l.quantity])).toEqual([['LABOR', '3'], ['PART', '1']]);
    // A discounted line goes in and out of the totals.
    const withLine = (await as('recepA').post(`/quotes/${quoteV1}/lines`, { kind: 'OTHER', description: 'Gestión de residuos', quantity: '1', unitPrice: '10.01', discountPct: '10' }).expect(201)).body;
    expect(withLine.lines[2].net).toBe('9.01');
    expect(withLine.subtotal).toBe('284.01');
    await as('recepA').delete(`/quotes/${quoteV1}/lines/${withLine.lines[2].id}`).expect(200);
    await as('recepA').post(`/quotes/${quoteV1}/lines`, { kind: 'OTHER', description: 'X', quantity: '1', unitPrice: '1.001' }).expect(400);
  });

  it('accepting requires a sent and valid quote, stores the evidence and approves the work order', async () => {
    await as('recepA').post(`/quotes/${quoteV1}/accept`, { acceptedByName: 'Cliente', note: 'En mostrador' }).expect(409);
    await as('recepA').post(`/quotes/${quoteV1}/send`).expect(201);
    await as('recepA').post(`/quotes/${quoteV1}/lines`, { kind: 'OTHER', description: 'X', quantity: '1', unitPrice: '1' }).expect(409);
    const v2 = (await as('recepA').post(`/work-orders/${wo}/quotes`).expect(201)).body;
    expect(v2.version).toBe(2);

    await f.prisma.quote.update({ where: { id: quoteV1 }, data: { validUntil: new Date(Date.now() - 1000) } });
    expect((await as('recepA').get(`/quotes/${quoteV1}`).expect(200)).body.status).toBe('EXPIRED');
    await as('recepA').post(`/quotes/${quoteV1}/accept`, { acceptedByName: 'Cliente', note: 'En mostrador' }).expect(409);
    await f.prisma.quote.update({ where: { id: quoteV1 }, data: { validUntil: new Date(Date.now() + 86_400_000) } });

    await as('recepA').post(`/quotes/${quoteV1}/accept`, { acceptedByName: 'Ana Cliente', note: '' }).expect(400);
    const accepted = (await as('recepA').post(`/quotes/${quoteV1}/accept`, { acceptedByName: 'Ana Cliente', note: 'Firma en papel nº 12' }).expect(201)).body;
    expect(accepted).toMatchObject({ status: 'ACCEPTED', acceptedByName: 'Ana Cliente', decisionNote: 'Firma en papel nº 12', decidedByName: 'recepA' });
    expect((await as('recepA').get(`/quotes/${v2.id}`).expect(200)).body).toMatchObject({ status: 'REJECTED', decisionNote: 'Sustituido por la versión 1' });
    const order = (await as('jefeA').get(`/work-orders/${wo}`).expect(200)).body;
    expect(order.status).toBe('APPROVED');
    expect(order.tasks[0].approvedAt).not.toBeNull();
    expect(order.transitions.at(-1).reason).toBe('Presupuesto v1 aceptado por Ana Cliente');
  });

  it('invoice: only with the work order finished, one per work order, copied from the accepted quote', async () => {
    await as('contaA').post(`/work-orders/${wo}/invoices`).expect(409);
    await setStatus(wo, 'COMPLETED');
    await as('recepA').post(`/work-orders/${wo}/invoices`).expect(403);
    const draft = (await as('contaA').post(`/work-orders/${wo}/invoices`).expect(201)).body;
    invoice = draft.id;
    expect(draft).toMatchObject({ code: 'Borrador', status: 'DRAFT', total: '332.75', paymentStatus: null });
    await as('contaA').post(`/work-orders/${wo}/invoices`).expect(409);
    await as('contaA').get(`/invoices/${invoice}/pdf`).expect(409);
  });

  it('issuing: sequential number without duplicates even if requested twice at once, stored PDF and queued email', async () => {
    const res = await Promise.all([1, 2].map(() => as('contaA').post(`/invoices/${invoice}/issue`, { sendEmail: true })));
    expect(res.map((r) => r.status).sort((a, b) => a - b)).toEqual([201, 409]);
    const issued = (await as('contaA').get(`/invoices/${invoice}`).expect(200)).body;
    expect(issued).toMatchObject({ status: 'ISSUED', code: `F${year}-00001`, paymentStatus: 'PENDING', balance: '332.75' });
    expect(issued.emails).toHaveLength(1);
    expect(issued.emails[0]).toMatchObject({ channel: 'EMAIL', type: 'INVOICE_ISSUED', status: 'PENDING' });
    const pdf = await as('recepA').get(`/invoices/${invoice}/pdf`).buffer(true).expect(200).expect('content-type', 'application/pdf');
    expect(pdf.body.subarray(0, 4).toString()).toBe('%PDF');
    await as('adminB').get(`/invoices/${invoice}/pdf`).expect(404);
  });

  it('an issued invoice is neither edited nor deleted, not even from the database', async () => {
    await as('contaA').post(`/invoices/${invoice}/lines`, { kind: 'OTHER', description: 'X', quantity: '1', unitPrice: '1' }).expect(409);
    await as('contaA').delete(`/invoices/${invoice}`).expect(409);
    await expect(f.prisma.invoice.update({ where: { id: invoice }, data: { total: '1' } })).rejects.toThrow();
    await expect(f.prisma.invoice.delete({ where: { id: invoice } })).rejects.toThrow();
    await expect(f.prisma.documentLine.updateMany({ where: { invoiceId: invoice }, data: { unitPrice: '1' } })).rejects.toThrow();
  });

  it('issuing different invoices at once does not repeat numbers', async () => {
    const drafts: string[] = [];
    for (const plate of ['1001FAC', '1002FAC', '1003FAC']) {
      const id = await newWorkOrder(plate);
      await setStatus(id, 'COMPLETED');
      const draft = (await as('contaA').post(`/work-orders/${id}/invoices`).expect(201)).body.id;
      await as('contaA').post(`/invoices/${draft}/lines`, { kind: 'OTHER', description: 'Revisión', quantity: '1', unitPrice: '50' }).expect(201);
      drafts.push(draft);
    }
    const res = await Promise.all(drafts.map((d) => as('contaA').post(`/invoices/${d}/issue`, {})));
    expect(res.map((r) => r.status)).toEqual([201, 201, 201]);
    expect(res.map((r) => r.body.code).sort((a: string, b: string) => a.localeCompare(b))).toEqual([2, 3, 4].map((n) => `F${year}-0000${n}`));
    expect(res.every((r) => r.body.emails.length === 0)).toBe(true);
  });

  it('partial payments update the balance, without exceeding it or duplicating', async () => {
    const k = key();
    const pay = (amount: string, idempotencyKey = key()) => as('recepA').post(`/invoices/${invoice}/payments`, { amount, method: 'CARD', idempotencyKey });
    await as('mecA').post(`/invoices/${invoice}/payments`, { amount: '1', method: 'CASH', idempotencyKey: key() }).expect(403);
    expect((await pay('100', k).expect(201)).body).toMatchObject({ paid: '100.00', balance: '232.75', paymentStatus: 'PARTIAL' });
    await pay('100', k).expect(201);
    expect(await f.prisma.payment.count({ where: { invoiceId: invoice } })).toBe(1);
    // Half paid it is still outstanding; paid, no longer.
    const unpaid = async () => (await as('contaA').get('/invoices?open=true&pageSize=100').expect(200)).body.items.map((i: { id: string }) => i.id);
    expect(await unpaid()).toContain(invoice);
    await pay('232.76').expect(409);
    const res = await Promise.all([pay('200'), pay('200')]);
    expect(res.map((r) => r.status).sort((a, b) => a - b)).toEqual([201, 409]);
    expect((await pay('32.75').expect(201)).body).toMatchObject({ balance: '0.00', paymentStatus: 'PAID' });
    await pay('0.01').expect(409);
    expect(await unpaid()).not.toContain(invoice);
    expect(await unpaid()).toHaveLength(3);
  });

  it('credit note: R series, negative lines and a link to the original; only one', async () => {
    const draftId = (await as('contaA').get(`/invoices?status=DRAFT`).expect(200)).body.items[0]?.id;
    if (draftId) await as('contaA').post(`/invoices/${draftId}/rectify`, { reason: 'Error' }).expect(409);
    const rect = (await as('contaA').post(`/invoices/${invoice}/rectify`, { reason: 'Descuento no aplicado' }).expect(201)).body;
    expect(rect).toMatchObject({ status: 'DRAFT', rectifiesId: invoice, total: '-332.75', rectificationReason: 'Descuento no aplicado' });
    await as('contaA').post(`/invoices/${invoice}/rectify`, { reason: 'Otra vez' }).expect(409);
    const issued = (await as('contaA').post(`/invoices/${rect.id}/issue`, {}).expect(201)).body;
    expect(issued).toMatchObject({ code: `R${year}-00001`, rectifiesCode: `F${year}-00001` });
    expect((await as('contaA').get(`/invoices/${invoice}`).expect(200)).body.rectifiedById).toBe(rect.id);
  });

  it('customer page: what they owe and what is overdue; a credited invoice is no longer owed', async () => {
    const customer = (await as('recepA').post('/customers', { name: 'Cliente con deuda' }).expect(201)).body.id;
    const vehicle = (await as('recepA').post('/vehicles', { customerId: customer, plate: '7777DEU', make: 'Seat', model: 'León' }).expect(201)).body.id;
    const order = (await as('recepA').post('/work-orders', { vehicleId: vehicle, complaint: 'Ruido' }).expect(201)).body.id;
    const bill = async (unitPrice: string) => {
      const { id } = (await as('contaA').post('/invoices', { customerId: customer }).expect(201)).body;
      await as('contaA').post(`/invoices/${id}/lines`, { kind: 'OTHER', description: 'Trabajo', quantity: '1', unitPrice }).expect(201);
      await as('contaA').post(`/invoices/${id}/issue`, {}).expect(201);
      return id as string;
    };
    const account = async (name = 'recepA') => (await as(name).get(`/customers/${customer}/account`).expect(200)).body;
    expect(await account()).toEqual({ pending: '0.00', pendingCount: 0, overdue: '0.00', overdueCount: 0 });
    const [late, wrong] = [await bill('100'), await bill('50')];
    await as('contaA').post(`/invoices/${late}/payments`, { amount: '21', method: 'CASH', idempotencyKey: key() }).expect(201);
    await f.prisma.$transaction([
      f.prisma.$executeRaw`SELECT set_config('motorops.allow_purge', 'on', true)`,
      f.prisma.invoice.update({ where: { id: late }, data: { dueDate: new Date(Date.now() - 60_000) } }),
    ]);
    expect(await account()).toEqual({ pending: '160.50', pendingCount: 2, overdue: '100.00', overdueCount: 1 });

    // The credit note counts when issued, not as a draft.
    const rect = (await as('contaA').post(`/invoices/${wrong}/rectify`, { reason: 'No era suya' }).expect(201)).body.id;
    expect((await account()).pendingCount).toBe(2);
    await as('contaA').post(`/invoices/${rect}/issue`, {}).expect(201);
    expect(await account()).toEqual({ pending: '100.00', pendingCount: 1, overdue: '100.00', overdueCount: 1 });
    expect((await as('contaA').get(`/invoices/${wrong}`).expect(200)).body).toMatchObject({ balance: '0.00', paymentStatus: 'RECTIFIED' });
    await as('contaA').post(`/invoices/${wrong}/payments`, { amount: '1', method: 'CASH', idempotencyKey: key() }).expect(409);
    const list = async (query: string) => (await as('recepA').get(`${query}&customerId=${customer}`).expect(200)).body.items.map((i: { id: string }) => i.id);
    expect(await list('/invoices?open=true')).toEqual([late]);
    expect(await list('/invoices?pageSize=50')).toHaveLength(3);
    expect(await list('/work-orders?pageSize=50')).toEqual([order]);

    await as('mecA').get(`/customers/${customer}/account`).expect(403);
    await as('adminB').get(`/customers/${customer}/account`).expect(404);
  });

  it('VeriFactu: one chained record per issued invoice, unalterable, and the chain verifies', async () => {
    const records = await f.prisma.billingRecord.findMany({ where: { organizationId: f.orgs.A }, orderBy: { sequence: 'asc' } });
    expect(records.map((r) => r.sequence)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    records.forEach((r, i) => expect(r.previousHash).toBe(i ? records[i - 1].hash : null));
    expect(records[0]).toMatchObject({ issuerTaxId: 'B00000000', invoiceType: 'F1', total: '332.75', taxTotal: '57.75' });
    expect(records[4]).toMatchObject({ invoiceType: 'R4', total: '-332.75' });
    const issued = (await as('recepA').get(`/invoices/${invoice}`).expect(200)).body;
    expect(issued.verifactu).toMatchObject({ sequence: 1, hash: records[0].hash, submitted: false });
    expect(issued.verifactu.qrUrl).toContain(`nif=B00000000&numserie=F${year}-00001&`);
    expect((await as('contaA').get('/verifactu/chain').expect(200)).body).toMatchObject({ records: 8, brokenAt: null });
    await expect(f.prisma.billingRecord.update({ where: { id: records[1].id }, data: { total: '1.00' } })).rejects.toThrow();
    await expect(f.prisma.billingRecord.delete({ where: { id: records[1].id } })).rejects.toThrow();
    // A record tampered with underneath the application breaks the chain from that point on.
    await f.prisma.$transaction([
      f.prisma.$executeRaw`SELECT set_config('motorops.allow_purge', 'on', true)`,
      f.prisma.billingRecord.update({ where: { id: records[2].id }, data: { total: '1.00' } }),
    ]);
    expect((await as('contaA').get('/verifactu/chain').expect(200)).body.brokenAt).toMatchObject({ sequence: 3 });
    await f.prisma.$transaction([
      f.prisma.$executeRaw`SELECT set_config('motorops.allow_purge', 'on', true)`,
      f.prisma.billingRecord.update({ where: { id: records[2].id }, data: { total: records[2].total } }),
    ]);
    expect((await as('adminB').get('/verifactu/chain').expect(200)).body).toMatchObject({ records: 0 });
  });

  it('Facturae: XML of the issued invoice, with the credit note flagged; not of drafts nor of another workshop', async () => {
    const res = await as('contaA').get(`/invoices/${invoice}/facturae`).buffer(true).expect(200).expect('content-type', /application\/xml/);
    const xml = res.text ?? res.body.toString();
    expect(xml).toContain('<SchemaVersion>3.2.2</SchemaVersion>');
    expect(xml).toContain('<InvoiceTotal>332.75</InvoiceTotal>');
    expect(xml).toContain('<InvoiceClass>OO</InvoiceClass>');
    if (process.env.FACTURAE_DUMP) (await import('node:fs')).writeFileSync(process.env.FACTURAE_DUMP, xml);
    const rect = (await as('contaA').get(`/invoices/${invoice}`).expect(200)).body.rectifiedById;
    const rxml = (await as('contaA').get(`/invoices/${rect}/facturae`).buffer(true).expect(200)).text;
    if (process.env.FACTURAE_DUMP) (await import('node:fs')).writeFileSync(`${process.env.FACTURAE_DUMP}.r.xml`, rxml);
    expect(rxml).toContain('<InvoiceClass>OR</InvoiceClass><Corrective>');
    expect(rxml).toContain('<InvoiceTotal>-332.75</InvoiceTotal>');
    await as('adminB').get(`/invoices/${invoice}/facturae`).expect(404);
  });

  it('manual retry only of failed emails', async () => {
    const [email] = (await as('contaA').get(`/invoices/${invoice}`).expect(200)).body.emails;
    await as('contaA').post(`/message-deliveries/${email.id}/retry`).expect(409);
    await f.prisma.messageDelivery.update({ where: { id: email.id }, data: { status: 'FAILED', attempts: 5, lastError: 'SMTP caído' } });
    await as('jefeA').post(`/message-deliveries/${email.id}/retry`).expect(403);
    await as('adminB').post(`/message-deliveries/${email.id}/retry`).expect(404);
    await as('contaA').post(`/message-deliveries/${email.id}/retry`).expect(204);
    expect(await f.prisma.messageDelivery.findUniqueOrThrow({ where: { id: email.id } })).toMatchObject({ status: 'PENDING', attempts: 0, lastError: null });
  });

  it('quantities: positive on ordinary invoices and quotes, and bounded amounts', async () => {
    const id = await newWorkOrder('2001FAC');
    const quote = (await as('recepA').post(`/work-orders/${id}/quotes`).expect(201)).body.id;
    await as('recepA').post(`/quotes/${quote}/lines`, { kind: 'OTHER', description: 'Abono', quantity: '-1', unitPrice: '10' }).expect(422);
    await setStatus(id, 'COMPLETED');
    const draft = (await as('contaA').post(`/work-orders/${id}/invoices`).expect(201)).body.id;
    await as('contaA').post(`/invoices/${draft}/lines`, { kind: 'OTHER', description: 'Abono', quantity: '-3', unitPrice: '50' }).expect(422);
    await as('contaA').post(`/invoices/${draft}/lines`, { kind: 'OTHER', description: 'Enorme', quantity: '999999999', unitPrice: '99999999' }).expect(400);
  });

  it('a work order with an issued invoice is not cancelled, nor is a cancelled one invoiced', async () => {
    const [issuedWo, draftWo] = [await newWorkOrder('2002FAC'), await newWorkOrder('2003FAC')];
    const drafts: string[] = [];
    for (const id of [issuedWo, draftWo]) {
      await setStatus(id, 'COMPLETED');
      const draft = (await as('contaA').post(`/work-orders/${id}/invoices`).expect(201)).body.id;
      await as('contaA').post(`/invoices/${draft}/lines`, { kind: 'OTHER', description: 'Revisión', quantity: '1', unitPrice: '50' }).expect(201);
      drafts.push(draft);
    }
    await as('contaA').post(`/invoices/${drafts[0]}/issue`, {}).expect(201);
    await as('jefeA').post(`/work-orders/${issuedWo}/transitions`, { to: 'CANCELLED', reason: 'Prueba' }).expect(409);
    await as('jefeA').post(`/work-orders/${draftWo}/transitions`, { to: 'CANCELLED', reason: 'Prueba' }).expect(201);
    await as('contaA').post(`/invoices/${drafts[1]}/issue`, {}).expect(409);
  });

  it('uninvoiced jobs: the amount of their future invoice, and what is not charged leaves with its reason', async () => {
    const list = async (query = '') => (await as('contaA').get(`/invoices/uninvoiced?q=SFAC${query}`).expect(200)).body;
    const [quoted, bare] = [await newWorkOrder('1111SFAC'), await newWorkOrder('2222SFAC')];
    for (const id of [quoted, bare]) await as('jefeA').post(`/work-orders/${id}/tasks`, { description: 'Revisión', estimatedMinutes: 120 }).expect(201);
    const quote = (await as('recepA').post(`/work-orders/${quoted}/quotes`).expect(201)).body.id;
    await as('recepA').post(`/quotes/${quote}/lines`, { kind: 'OTHER', description: 'Residuos', quantity: '1', unitPrice: '10' }).expect(201);
    await as('recepA').post(`/quotes/${quote}/send`).expect(201);
    await as('recepA').post(`/quotes/${quote}/accept`, { acceptedByName: 'Cliente', note: 'En mostrador' }).expect(201);
    expect((await list()).total).toBe(0);
    await as('contaA').post(`/work-orders/${bare}/no-charge`, { reason: 'Garantía' }).expect(409);

    for (const id of [quoted, bare]) await setStatus(id, 'COMPLETED');
    const pending = await list();
    // 2 h × €45 + 21 %: with the €10 added to the accepted quote, and without them.
    expect(pending.items.map((w: { id: string; total: string; plate: string }) => [w.id, w.total, w.plate])).toEqual([[quoted, '121.00', '1111SFAC'], [bare, '108.90', '2222SFAC']]);
    await as('mecA').get('/invoices/uninvoiced').expect(403);
    expect((await as('adminB').get('/invoices/uninvoiced').expect(200)).body.total).toBe(0);

    await as('recepA').post(`/work-orders/${bare}/no-charge`, { reason: 'Garantía' }).expect(403);
    await as('adminB').post(`/work-orders/${bare}/no-charge`, { reason: 'Garantía' }).expect(404);
    await as('contaA').post(`/work-orders/${bare}/no-charge`, { reason: ' ' }).expect(400);
    await as('contaA').post(`/work-orders/${bare}/no-charge`, { reason: 'Garantía' }).expect(204);
    expect((await list()).items.map((w: { id: string }) => w.id)).toEqual([quoted]);
    expect((await list('&noCharge=true')).items).toMatchObject([{ id: bare, noChargeReason: 'Garantía' }]);
    await as('contaA').delete(`/work-orders/${bare}/no-charge`).expect(204);
    expect((await list()).total).toBe(2);

    // Invoicing it removes the mark; with a draft it is no longer pending, and it comes back when the draft is deleted.
    await as('contaA').post(`/work-orders/${bare}/no-charge`, { reason: 'Garantía' }).expect(204);
    const draft = (await as('contaA').post(`/work-orders/${bare}/invoices`).expect(201)).body;
    expect(draft.total).toBe('108.90');
    expect((await list()).total).toBe(1);
    await as('contaA').post(`/work-orders/${bare}/no-charge`, { reason: 'Garantía' }).expect(409);
    await as('contaA').delete(`/invoices/${draft.id}`).expect(204);
    expect((await list()).total).toBe(2);
    expect(await f.prisma.auditEvent.count({ where: { resourceId: bare, action: { in: ['workOrder.noCharge', 'workOrder.charge'] } } })).toBe(3);
  });
});
