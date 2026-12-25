import { randomUUID } from 'node:crypto';
import { createTenantFixture } from './fixtures.js';

describe('Job templates (e2e)', () => {
  let f: Awaited<ReturnType<typeof createTenantFixture>>;
  const cookies: Record<string, string> = {};
  let template: string;
  let inStock: string;
  let missing: string;

  const as = (name: string) => ({
    get: (url: string) => f.http().get(`/api/v1${url}`).set('Cookie', cookies[name]),
    post: (url: string, body: object = {}) => f.http().post(`/api/v1${url}`).set('Cookie', cookies[name]).send(body),
    patch: (url: string, body: object) => f.http().patch(`/api/v1${url}`).set('Cookie', cookies[name]).send(body),
    delete: (url: string) => f.http().delete(`/api/v1${url}`).set('Cookie', cookies[name]),
  });
  async function newWorkOrder(plate: string) {
    const customerId = (await as('recepA').post('/customers', { name: `Cliente ${plate}`, email: `${plate.toLowerCase()}@clientes.test` }).expect(201)).body.id;
    const vehicleId = (await as('recepA').post('/vehicles', { customerId, plate, make: 'Kia', model: 'Ceed' }).expect(201)).body.id;
    return (await as('recepA').post('/work-orders', { vehicleId, complaint: 'Frenos' }).expect(201)).body.id as string;
  }
  const balance = async (productId: string) => (await f.prisma.stockBalance.findFirst({ where: { productId } }))?.reserved.toString();
  const descriptions = (quote: { lines: { description: string }[] }) => quote.lines.map((l) => l.description);

  beforeAll(async () => {
    f = await createTenantFixture({ recepA: [['A', 'RECEPTION']], jefeA: [['A', 'WORKSHOP_MANAGER']], mecA: [['A', 'MECHANIC']], adminB: [['B', 'ADMIN']] });
    for (const name of ['recepA', 'jefeA', 'mecA', 'adminB']) cookies[name] = await f.login(name);
    inStock = (await as('jefeA').post('/products', { sku: 'PAS-01', name: 'Pastillas', sellPrice: '40' }).expect(201)).body.id;
    missing = (await as('jefeA').post('/products', { sku: 'DIS-01', name: 'Discos', sellPrice: '60' }).expect(201)).body.id;
    await as('jefeA').post(`/products/${inStock}/entries`, { quantity: '5', unitCost: '20', idempotencyKey: randomUUID() }).expect(201);
  });
  afterAll(() => f.cleanup());

  it('defined by whoever decides the tasks; the front desk sees them and the mechanic does not', async () => {
    await as('recepA').post('/job-templates', { name: 'Frenos' }).expect(403);
    await as('mecA').get('/job-templates').expect(403);
    template = (await as('jefeA').post('/job-templates', { name: 'Frenos delanteros' }).expect(201)).body.id;
    await as('jefeA').post('/job-templates', { name: 'FRENOS delanteros' }).expect(409);
    await as('jefeA').post(`/job-templates/${template}/tasks`, { description: 'Cambiar pastillas y discos', estimatedMinutes: 90 }).expect(201);
    await as('jefeA').post(`/job-templates/${template}/parts`, { productId: inStock, quantity: '1' }).expect(201);
    await as('jefeA').post(`/job-templates/${template}/parts`, { productId: inStock, quantity: '2' }).expect(409);
    const full = (await as('jefeA').post(`/job-templates/${template}/parts`, { productId: missing, quantity: '2' }).expect(201)).body;
    // 1,5 h × 45 € + 40 € + 2 × 60 €
    expect(full).toMatchObject({ taskCount: 1, partCount: 2, minutes: 90, price: '227.50' });
    expect((await as('recepA').get('/job-templates?q=pastillas').expect(200)).body.items).toMatchObject([{ id: template, price: '227.50' }]);
    // A part used by a job cannot be deleted.
    await as('jefeA').delete(`/products/${missing}`).expect(409);
  });

  it('another workshop neither sees nor uses it, nor can put parts that are not its own in theirs', async () => {
    await as('adminB').get(`/job-templates/${template}`).expect(404);
    await as('adminB').delete(`/job-templates/${template}`).expect(404);
    const other = (await as('adminB').post('/job-templates', { name: 'Frenos delanteros' }).expect(201)).body.id;
    await as('adminB').post(`/job-templates/${other}/parts`, { productId: inStock, quantity: '1' }).expect(404);
    const { tasks } = (await as('jefeA').get(`/job-templates/${template}`).expect(200)).body;
    await as('adminB').patch(`/job-templates/${other}/tasks/${tasks[0].id}`, { description: 'X', estimatedMinutes: 1 }).expect(404);
    await as('adminB').post(`/job-templates/${other}/tasks`, { description: 'X', estimatedMinutes: 1 }).expect(201);
    await as('adminB').post(`/work-orders/${await newWorkOrder('1000JOB')}/job-templates`, { jobTemplateId: other }).expect(404);
  });

  it('builds the quote in one go: tasks, reserved parts and a warning of what is missing', async () => {
    const wo = await newWorkOrder('1001JOB');
    await as('mecA').post(`/work-orders/${wo}/job-templates`, { jobTemplateId: template }).expect(403);
    // Two presses at once: only one adds it.
    const res = await Promise.all([1, 2].map(() => as('recepA').post(`/work-orders/${wo}/job-templates`, { jobTemplateId: template })));
    expect(res.map((r) => r.status).sort((a, b) => a - b)).toEqual([201, 409]);
    const quote = res.find((r) => r.status === 201)!.body;
    expect(quote).toMatchObject({ version: 1, status: 'DRAFT', subtotal: '227.50', missingParts: ['DIS-01 Discos'] });
    expect(descriptions(quote)).toEqual(['Cambiar pastillas y discos', 'PAS-01 Pastillas', 'DIS-01 Discos']);
    expect(await balance(inStock)).toBe('1');
    const order = (await as('jefeA').get(`/work-orders/${wo}`).expect(200)).body;
    expect(order.tasks).toMatchObject([{ description: 'Cambiar pastillas y discos', estimatedMinutes: 90, billable: true }]);

    // A new version keeps the part that was only in the quote, without repeating the others.
    await as('recepA').post(`/quotes/${quote.id}/send`).expect(201);
    const v2 = (await as('recepA').post(`/work-orders/${wo}/quotes`).expect(201)).body;
    expect(v2).toMatchObject({ version: 2, subtotal: '227.50' });
    expect(descriptions(v2)).toEqual(descriptions(quote));

    // When it arrives and is reserved, it is neither missing nor charged twice.
    await as('jefeA').post(`/products/${missing}/entries`, { quantity: '2', unitCost: '30', idempotencyKey: randomUUID() }).expect(201);
    await as('jefeA').post(`/work-orders/${wo}/parts`, { productId: missing, quantity: '2', idempotencyKey: randomUUID() }).expect(201);
    expect((await as('recepA').get(`/quotes/${v2.id}`).expect(200)).body.missingParts).toEqual([]);
    expect((await as('recepA').post(`/work-orders/${wo}/quotes`).expect(201)).body).toMatchObject({ version: 3, subtotal: '227.50' });
  });

  it('a second job adds to the same draft; with more units than there are, it warns', async () => {
    const wo = await newWorkOrder('1002JOB');
    const first = (await as('recepA').post(`/work-orders/${wo}/job-templates`, { jobTemplateId: template }).expect(201)).body;
    const more = (await as('jefeA').post('/job-templates', { name: 'Frenos traseros' }).expect(201)).body.id;
    await as('recepA').post(`/work-orders/${wo}/job-templates`, { jobTemplateId: more }).expect(409); // empty
    await as('jefeA').post(`/job-templates/${more}/parts`, { productId: inStock, quantity: '50' }).expect(201);
    const both = (await as('recepA').post(`/work-orders/${wo}/job-templates`, { jobTemplateId: more }).expect(201)).body;
    expect(both).toMatchObject({ id: first.id, version: 1 });
    expect(both.lines).toHaveLength(4);
    // 1 of the 51 quoted is reserved.
    expect(both.missingParts).toEqual(['PAS-01 Pastillas', 'DIS-01 Discos']);
    await as('recepA').post(`/quotes/${both.id}/send`).expect(201);
    expect((await as('recepA').post(`/work-orders/${wo}/quotes`).expect(201)).body.subtotal).toBe(both.subtotal);
  });

  it('it is not added to a closed work order, and deleting the template does not touch what was already quoted', async () => {
    const wo = await newWorkOrder('1003JOB');
    const quote = (await as('recepA').post(`/work-orders/${wo}/job-templates`, { jobTemplateId: template }).expect(201)).body;
    await as('jefeA').delete(`/job-templates/${template}`).expect(204);
    expect((await as('recepA').get(`/quotes/${quote.id}`).expect(200)).body.lines).toHaveLength(3);
    expect((await as('jefeA').post('/job-templates/base').expect(201)).body.created).toBeGreaterThan(0);
    expect((await as('jefeA').post('/job-templates/base').expect(201)).body.created).toBe(0);
    const base = (await as('jefeA').get('/job-templates?q=aceite').expect(200)).body.items[0].id;
    await f.prisma.workOrder.update({ where: { id: wo }, data: { status: 'DELIVERED', closedAt: new Date() } });
    await as('recepA').post(`/work-orders/${wo}/job-templates`, { jobTemplateId: base }).expect(409);
  });
});
