import QRCode from 'qrcode';
import { createTenantFixture } from './fixtures.js';

/** Repairs and maintenance of the fleet's machines. */
describe('Machinery interventions (e2e)', () => {
  let f: Awaited<ReturnType<typeof createTenantFixture>>;
  const cookies: Record<string, string> = {};
  let machine: string;
  let employee: string;
  let product: string;
  const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);

  beforeAll(async () => {
    f = await createTenantFixture({
      adminA: [['A', 'ADMIN']],
      jefeA: [['A', 'WORKSHOP_MANAGER']],
      contaA: [['A', 'ACCOUNTING']],
      mecA: [['A', 'MECHANIC']],
      adminB: [['B', 'ADMIN']],
    });
    for (const name of ['adminA', 'jefeA', 'contaA', 'mecA', 'adminB']) cookies[name] = await f.login(name);
    machine = (await as('jefeA').post('/fleet/machines', { code: 'CE-900', category: 'FORKLIFT', make: 'Linde', model: 'E20', hourMeter: 1000 }).expect(201)).body.id;
    employee = (await as('adminA').post('/employees', { code: 'E90', name: 'Técnico Ejemplo', hourlyCost: '18' }).expect(201)).body.id;
    product = (await as('adminA').post('/products', { sku: 'INT-FIL-01', name: 'Filtro hidráulico', category: 'Filtros', unit: 'ud', sellPrice: '30', minStock: '0' }).expect(201)).body.id;
    await as('adminA').post(`/products/${product}/entries`, { quantity: '10', unitCost: '12', idempotencyKey: crypto.randomUUID() }).expect(201);
  });

  afterAll(() => f.cleanup());

  const as = (name: string) => ({
    get: (url: string) => f.http().get(`/api/v1${url}`).set('Cookie', cookies[name]),
    post: (url: string, body: object = {}) => f.http().post(`/api/v1${url}`).set('Cookie', cookies[name]).send(body),
    patch: (url: string, body: object) => f.http().patch(`/api/v1${url}`).set('Cookie', cookies[name]).send(body),
    delete: (url: string) => f.http().delete(`/api/v1${url}`).set('Cookie', cookies[name]),
  });

  const repair = { machineId: '', kind: 'REPAIR', place: 'CUSTOMER_SITE', placeDetail: 'Nave del cliente', fault: 'No levanta el mástil' };

  it('records a repair with who reported it, where it is done and who does it', async () => {
    const res = await as('mecA')
      .post('/fleet/interventions', { ...repair, machineId: machine, reportedByName: 'Carretillero', technicianIds: [employee], minutes: 90 })
      .expect(201);
    expect(res.body).toMatchObject({
      code: 'IM-00001',
      kind: 'REPAIR',
      status: 'PLANNED',
      place: 'CUSTOMER_SITE',
      reportedByName: 'Carretillero',
      machineCode: 'CE-900',
      overdue: false,
    });
    expect(res.body.technicians).toEqual([{ employeeId: employee, name: 'Técnico Ejemplo' }]);
  });

  it('stores every breakdown recorded at once, each with its number', async () => {
    const all = await Promise.all(Array.from({ length: 6 }, () => as('mecA').post('/fleet/interventions', { ...repair, machineId: machine })));
    expect(all.map((r) => r.status)).toEqual(Array(6).fill(201));
    expect(new Set(all.map((r) => r.body.code)).size).toBe(6);
  });

  it("asks where the job is done when it is not in the workshop, and does not allow another workshop's parts", async () => {
    await as('mecA').post('/fleet/interventions', { machineId: machine, kind: 'REPAIR', place: 'ROADSIDE', fault: 'Rueda partida' }).expect(400);
    await as('mecA').post('/fleet/interventions', { machineId: machine, kind: 'REPAIR', fault: 'Ruido', technicianIds: [crypto.randomUUID()] }).expect(404);
    await as('adminB').post('/fleet/interventions', { ...repair, machineId: machine }).expect(404);
  });

  it('deducts the parts from the warehouse and raises the hour meter on closing it', async () => {
    const id = (await as('mecA').post('/fleet/interventions', { ...repair, machineId: machine, technicianIds: [employee] }).expect(201)).body.id;
    await as('mecA').post(`/fleet/interventions/${id}/start`).expect(201);
    expect((await as('mecA').get(`/fleet/machines/${machine}`).expect(200)).body.status).toBe('MAINTENANCE');
    await as('mecA').post(`/fleet/interventions/${id}/parts`, { productId: product, quantity: '2' }).expect(201);

    const key = crypto.randomUUID();
    const done = await as('mecA').post(`/fleet/interventions/${id}/complete`, { completedOn: day(0), work: 'Latiguillo cambiado', hourMeter: 1120, idempotencyKey: key }).expect(201);
    expect(done.body).toMatchObject({ status: 'DONE', hourMeter: 1120 });
    expect(done.body.parts[0]).toMatchObject({ sku: 'INT-FIL-01', quantity: '2' });

    const after = await as('adminA').get(`/products/${product}`).expect(200);
    expect(after.body.onHand).toBe('8');
    const machineAfter = await as('mecA').get(`/fleet/machines/${machine}`).expect(200);
    expect(machineAfter.body).toMatchObject({ hourMeter: 1120, status: 'AVAILABLE' });
    expect(machineAfter.body.whereabouts.kind).toBe('WAREHOUSE');

    // Resending the same closing does not deduct again, and a closed intervention is no longer touched.
    await as('mecA').post(`/fleet/interventions/${id}/complete`, { completedOn: day(0), idempotencyKey: key }).expect(409);
    await as('mecA').post(`/fleet/interventions/${id}/parts`, { productId: product, quantity: '1' }).expect(409);
    expect((await as('adminA').get(`/products/${product}`).expect(200)).body.onHand).toBe('8');
  });

  it('a maintenance with a date leaves the next one planned and warns when it is overdue', async () => {
    const id = (await as('jefeA').post('/fleet/interventions', { machineId: machine, kind: 'MAINTENANCE', fault: 'Mantenimiento de las 1.000 horas' }).expect(201)).body.id;
    await as('jefeA')
      .post(`/fleet/interventions/${id}/complete`, { completedOn: day(-1), nextDueOn: day(-2), nextDueHours: 1500, idempotencyKey: crypto.randomUUID() })
      .expect(201);

    const planned = (await as('jefeA').get(`/fleet/interventions?machineId=${machine}&kind=MAINTENANCE&open=true`).expect(200)).body.items;
    expect(planned).toHaveLength(1);
    expect(planned[0]).toMatchObject({ kind: 'MAINTENANCE', status: 'PLANNED', plannedFor: day(-2), dueHours: 1500, nextDueHours: null, overdue: true });

    // The machine's page flags it and the calendar finds it by its day.
    const machineRow = (await as('mecA').get(`/fleet/machines/${machine}`).expect(200)).body;
    expect(machineRow.nextService).toMatchObject({ plannedFor: day(-2), dueHours: 1500, due: 'OVERDUE' });
    expect((await as('mecA').get(`/fleet/interventions?plannedOn=${day(-2)}`).expect(200)).body.total).toBe(1);

    // A repair does not set the next maintenance.
    const other = (await as('jefeA').post('/fleet/interventions', { machineId: machine, kind: 'REPAIR', fault: 'Ruido en el mástil' }).expect(201)).body.id;
    await as('jefeA').post(`/fleet/interventions/${other}/complete`, { nextDueOn: day(30), idempotencyKey: crypto.randomUUID() }).expect(422);
    await as('jefeA').post(`/fleet/interventions/${other}/cancel`).expect(201);
  });

  it('a maintenance by hours warns when the meter gets close and when it goes over', async () => {
    const m = (await as('jefeA').post('/fleet/machines', { code: 'CE-901', category: 'FORKLIFT', make: 'Linde', model: 'E20' }).expect(201)).body.id;
    const id = (await as('jefeA').post('/fleet/interventions', { machineId: m, kind: 'MAINTENANCE', fault: 'Cada 500 horas', dueHours: 500 }).expect(201)).body.id;
    const read = async (hourMeter: number) => (await as('mecA').post(`/fleet/machines/${m}/hours`, { hourMeter }).expect(200)).body.nextService.due;
    const today = async () => (await as('mecA').get('/reports/today').expect(200)).body.machines.items.filter((x: { machineId: string }) => x.machineId === m);
    expect((await as('mecA').get(`/fleet/machines/${m}`).expect(200)).body.nextService.due).toBeNull();
    expect(await read(449)).toBeNull();
    expect(await today()).toEqual([]);
    expect(await read(450)).toBe('SOON');
    expect(await today()).toMatchObject([{ kind: 'SERVICE', interventionId: id, dueHours: 500, hourMeter: 450, overdue: false }]);
    expect(await read(500)).toBe('OVERDUE');
    expect(await today()).toMatchObject([{ overdue: true }]);
    expect((await as('mecA').get(`/fleet/interventions/${id}`).expect(200)).body.overdue).toBe(true);

    // The meter does not go down, and whoever does not work on the machines does not record it.
    await as('mecA').post(`/fleet/machines/${m}/hours`, { hourMeter: 499 }).expect(409);
    await as('contaA').post(`/fleet/machines/${m}/hours`, { hourMeter: 600 }).expect(403);
    await as('adminB').post(`/fleet/machines/${m}/hours`, { hourMeter: 600 }).expect(404);

    // The next one can also go by hours alone; if not given, none is created.
    await as('mecA').post(`/fleet/interventions/${id}/complete`, { hourMeter: 510, nextDueHours: 1010, idempotencyKey: crypto.randomUUID() }).expect(201);
    const after = (await as('mecA').get(`/fleet/machines/${m}`).expect(200)).body;
    expect(after.nextService).toMatchObject({ plannedFor: null, dueHours: 1010, due: null });
    await as('mecA').post(`/fleet/interventions/${after.nextService.id}/complete`, { idempotencyKey: crypto.randomUUID() }).expect(201);
    expect((await as('mecA').get(`/fleet/machines/${m}`).expect(200)).body.nextService).toBeNull();
    await as('jefeA').post('/fleet/interventions', { machineId: m, kind: 'REPAIR', fault: 'Ruido', dueHours: 900 }).expect(400);
  });

  it('the office does not touch them and another workshop does not see them', async () => {
    const id = (await as('jefeA').get(`/fleet/interventions?machineId=${machine}`).expect(200)).body.items[0].id;
    await as('contaA').post('/fleet/interventions', { ...repair, machineId: machine }).expect(403);
    await as('contaA').get(`/fleet/interventions/${id}`).expect(200);
    await as('adminB').get(`/fleet/interventions/${id}`).expect(404);
    expect((await as('adminB').get('/fleet/interventions').expect(200)).body.total).toBe(0);
  });

  describe('job sheet for the customer (docs/adr/0051)', () => {
    let customer: string;
    let id: string;
    let image: string;

    beforeAll(async () => {
      image = `data:image/png;base64,${(await QRCode.toBuffer('firma')).toString('base64')}`;
      customer = (await as('adminA').post('/customers', { name: 'Almacenes Parte' }).expect(201)).body.id;
      const rented = (await as('jefeA').post('/fleet/machines', { code: 'CE-950', category: 'FORKLIFT', make: 'Toyota', model: '8FBE15' }).expect(201)).body.id;
      const contract = await as('adminA').post('/fleet/contracts', { machineId: rented, customerId: customer, type: 'RENTAL', startDate: day(0), endDate: day(10), amount: '50', billingPeriod: 'DAY' }).expect(201);
      await as('adminA').post(`/fleet/contracts/${contract.body.id}/activate`).expect(200);
      const res = await as('mecA').post('/fleet/interventions', { ...repair, machineId: rented }).expect(201);
      id = res.body.id;
      // The customer comes only from the active contract.
      expect(res.body).toMatchObject({ customerId: customer, customerName: 'Almacenes Parte', signature: null, invoice: null });
    });

    it('stores photos, and another workshop does not see them', async () => {
      const png = Buffer.from(image.split(',')[1], 'base64');
      const photo = await f.http().post('/api/v1/attachments').set('Cookie', cookies.mecA).field('interventionId', id).attach('file', png, 'averia.png').expect(201);
      expect((await as('mecA').get(`/attachments?interventionId=${id}`).expect(200)).body).toHaveLength(1);
      await as('adminB').get(`/attachments?interventionId=${id}`).expect(404);
      await as('adminB').get(`/attachments/${photo.body.id}`).expect(404);
      await as('mecA').get(`/attachments?interventionId=${id}&vehicleId=${id}`).expect(400);
    });

    it('it is signed once and only with the job closed; the PDF carries the signature', async () => {
      const sign = (who: string) => as(who).post(`/fleet/interventions/${id}/signature`, { signerName: 'Ana Pérez', remarks: 'Falta una rueda', image });
      await as('mecA').post(`/fleet/interventions/${id}/parts`, { productId: product, quantity: '1' }).expect(201);
      await sign('mecA').expect(409);
      await as('mecA').get(`/fleet/interventions/${id}/report.pdf`).expect(409);
      await as('mecA').post(`/fleet/interventions/${id}/complete`, { work: 'Latiguillo cambiado', minutes: 90, idempotencyKey: crypto.randomUUID() }).expect(201);
      await sign('contaA').expect(403);
      await sign('adminB').expect(404);
      await as('mecA').post(`/fleet/interventions/${id}/signature`, { signerName: 'Ana', image: 'data:image/png;base64,AAAA' }).expect(422);
      const [first, second] = await Promise.all([sign('mecA'), sign('mecA')]);
      expect([first.status, second.status].sort()).toEqual([201, 409]);
      expect((await as('mecA').get(`/fleet/interventions/${id}`).expect(200)).body).toMatchObject({ minutes: 90, signature: { signerName: 'Ana Pérez', remarks: 'Falta una rueda' } });
      const pdf = await as('mecA').get(`/fleet/interventions/${id}/report.pdf`).expect(200);
      expect(pdf.headers['content-type']).toContain('application/pdf');
      await as('adminB').get(`/fleet/interventions/${id}/report.pdf`).expect(404);
    });

    it('it is invoiced once, with labour and parts, without deducting them from the warehouse again', async () => {
      const bill = (who: string, customerId = customer) => as(who).post(`/fleet/interventions/${id}/invoice`, { customerId });
      await bill('mecA').expect(403);
      await bill('adminB').expect(404);
      await bill('contaA', crypto.randomUUID()).expect(404);
      const before = (await as('adminA').get(`/products/${product}`).expect(200)).body.onHand;
      const invoice = (await bill('contaA').expect(201)).body;
      expect(invoice).toMatchObject({ customerName: 'Almacenes Parte', workOrderId: null, intervention: { id } });
      expect(invoice.lines.map((l: { kind: string; quantity: string; unitPrice: string }) => [l.kind, l.quantity, l.unitPrice])).toEqual([['LABOR', '1.5', '45.00'], ['PART', '1', '30.00']]);
      await bill('contaA').expect(409);
      await as('adminA').patch('/organization', { taxId: 'B12345674' });
      await as('contaA').post(`/invoices/${invoice.id}/issue`, { sendEmail: false }).expect(201);
      expect((await as('adminA').get(`/products/${product}`).expect(200)).body.onHand).toBe(before);
      expect((await as('contaA').get(`/fleet/interventions/${id}`).expect(200)).body.invoice.id).toBe(invoice.id);
      // The mechanic does not see invoices.
      expect((await as('mecA').get(`/fleet/interventions/${id}`).expect(200)).body.invoice).toBeNull();
    });
  });
});
