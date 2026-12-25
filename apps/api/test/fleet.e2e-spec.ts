import { createTenantFixture } from './fixtures.js';

describe('Machinery fleet (e2e)', () => {
  let f: Awaited<ReturnType<typeof createTenantFixture>>;
  const cookies: Record<string, string> = {};
  let customer: string;
  let forklift: string;

  beforeAll(async () => {
    f = await createTenantFixture({
      adminA: [['A', 'ADMIN']],
      recepA: [['A', 'RECEPTION']],
      jefeA: [['A', 'WORKSHOP_MANAGER']],
      contaA: [['A', 'ACCOUNTING']],
      mecA: [['A', 'MECHANIC']],
      adminB: [['B', 'ADMIN']],
    });
    for (const name of ['adminA', 'recepA', 'jefeA', 'contaA', 'mecA', 'adminB']) cookies[name] = await f.login(name);
    customer = (await as('recepA').post('/customers', { name: 'Logística Ejemplo' }).expect(201)).body.id;
  });

  afterAll(() => f.cleanup());

  const as = (name: string) => ({
    get: (url: string) => f.http().get(`/api/v1${url}`).set('Cookie', cookies[name]),
    post: (url: string, body: object = {}) => f.http().post(`/api/v1${url}`).set('Cookie', cookies[name]).send(body),
    patch: (url: string, body: object) => f.http().patch(`/api/v1${url}`).set('Cookie', cookies[name]).send(body),
    delete: (url: string) => f.http().delete(`/api/v1${url}`).set('Cookie', cookies[name]),
  });

  const machine = { code: 'ce-001', category: 'FORKLIFT', make: 'Linde', model: 'E20', serialNumber: 'h2x386', powerSource: 'ELECTRIC', capacityKg: 2000, hourMeter: 1200, acquisitionCost: '18000', dailyRate: '60', monthlyRate: '950' };

  describe('machines', () => {
    it('registers a machine with a unique fleet number', async () => {
      const res = await as('jefeA').post('/fleet/machines', machine).expect(201);
      forklift = res.body.id;
      expect(res.body).toMatchObject({ code: 'CE-001', serialNumber: 'H2X386', status: 'AVAILABLE', currentContract: null, acquisitionCost: null });
      await as('jefeA').post('/fleet/machines', { ...machine, serialNumber: null }).expect(409);
      await as('jefeA').post('/fleet/machines', { ...machine, code: 'CE-002' }).expect(409);
    });

    it('only the office and the administrator see the acquisition cost', async () => {
      expect((await as('contaA').get(`/fleet/machines/${forklift}`).expect(200)).body.acquisitionCost).toBe('18000.00');
      expect((await as('recepA').get(`/fleet/machines/${forklift}`).expect(200)).body.acquisitionCost).toBeNull();
    });

    it('the mechanic sees the fleet for its maintenance but does not register machines, and neither does the office', async () => {
      await as('mecA').get('/fleet/machines').expect(200);
      await as('mecA').post('/fleet/machines', { ...machine, code: 'X0' }).expect(403);
      await as('contaA').post('/fleet/machines', { ...machine, code: 'X1' }).expect(403);
    });

    it('another workshop does not see it', async () => {
      await as('adminB').get(`/fleet/machines/${forklift}`).expect(404);
      expect((await as('adminB').get('/fleet/machines').expect(200)).body.total).toBe(0);
    });

    it('searches and filters by category', async () => {
      await as('jefeA').post('/fleet/machines', { code: 'TP-001', category: 'PALLET_TRUCK', make: 'Jungheinrich', model: 'AM 22' }).expect(201);
      expect((await as('recepA').get('/fleet/machines?q=linde').expect(200)).body.items.map((m: { code: string }) => m.code)).toEqual(['CE-001']);
      expect((await as('recepA').get('/fleet/machines?category=PALLET_TRUCK').expect(200)).body.items.map((m: { code: string }) => m.code)).toEqual(['TP-001']);
    });
  });

  describe('contracts', () => {
    let rental: string;

    it('validates dates and type', async () => {
      await as('recepA').post('/fleet/contracts', { machineId: forklift, customerId: customer, type: 'RENTING', startDate: '2027-01-01', amount: '700' }).expect(400);
      await as('recepA').post('/fleet/contracts', { machineId: forklift, customerId: customer, type: 'RENTAL', startDate: '2027-01-10', endDate: '2027-01-01', amount: '60' }).expect(400);
      await as('recepA').post('/fleet/contracts', { machineId: forklift, customerId: customer, type: 'RENTAL', startDate: '2027-01-01', amount: '60', residualValue: '100' }).expect(400);
      await as('jefeA').post('/fleet/contracts', { machineId: forklift, customerId: customer, type: 'RENTAL', startDate: '2027-01-01', amount: '60' }).expect(403);
    });

    it('creates a draft rental with a number and expected total', async () => {
      const res = await as('recepA')
        .post('/fleet/contracts', { machineId: forklift, customerId: customer, type: 'RENTAL', startDate: '2027-01-04', endDate: '2027-01-13', amount: '60', billingPeriod: 'DAY', deposit: '300' })
        .expect(201);
      rental = res.body.id;
      expect(res.body).toMatchObject({ code: 'CF-00001', status: 'DRAFT', billingPeriod: 'DAY', expectedTotal: '600.00', machineCode: 'CE-001', customerName: 'Logística Ejemplo' });
    });

    it('does not allow two live contracts of the same machine on overlapping dates', async () => {
      const res = await as('recepA').post('/fleet/contracts', { machineId: forklift, customerId: customer, type: 'RENTAL', startDate: '2027-01-10', amount: '60' }).expect(409);
      expect(res.body.message).toBe('La máquina ya tiene otro contrato en esas fechas');
      // Right after, yes.
      await as('recepA').post('/fleet/contracts', { machineId: forklift, customerId: customer, type: 'RENTAL', startDate: '2027-01-14', endDate: '2027-01-20', amount: '400', billingPeriod: 'WEEK' }).expect(201);
    });

    it('activating puts the machine on contract and copies the hour meter', async () => {
      const res = await as('recepA').post(`/fleet/contracts/${rental}/activate`).expect(200);
      expect(res.body).toMatchObject({ status: 'ACTIVE', hourMeterStart: 1200 });
      const m = (await as('recepA').get(`/fleet/machines/${forklift}`).expect(200)).body;
      expect(m).toMatchObject({ status: 'ON_CONTRACT', currentContract: { id: rental, code: 'CF-00001', customerName: 'Logística Ejemplo' } });
      // The status is not changed by hand with an active contract.
      await as('jefeA').patch(`/fleet/machines/${forklift}`, { status: 'MAINTENANCE' }).expect(409);
      // Active: only end and notes.
      await as('recepA').patch(`/fleet/contracts/${rental}`, { amount: '50' }).expect(409);
      await as('recepA').patch(`/fleet/contracts/${rental}`, { endDate: '2027-01-12', notes: 'Devuelve un día antes' }).expect(200);
    });

    it('a machine on contract is not deleted', async () => {
      await as('jefeA').delete(`/fleet/machines/${forklift}`).expect(409);
    });

    it('closing leaves the machine to be checked and updates the hour meter', async () => {
      await as('recepA').post(`/fleet/contracts/${rental}/close`, { endDate: '2027-01-12', hourMeterEnd: 1100 }).expect(422);
      const res = await as('recepA').post(`/fleet/contracts/${rental}/close`, { endDate: '2027-01-12', hourMeterEnd: 1268 }).expect(200);
      expect(res.body).toMatchObject({ status: 'CLOSED', endDate: '2027-01-12', hourMeterEnd: 1268, expectedTotal: '540.00' });
      expect((await as('recepA').get(`/fleet/machines/${forklift}`).expect(200)).body).toMatchObject({ status: 'REVIEW', hourMeter: 1268, currentContract: null });
      await as('jefeA').patch(`/fleet/machines/${forklift}`, { status: 'AVAILABLE' }).expect(200);
      await as('recepA').post(`/fleet/contracts/${rental}/close`, {}).expect(409);
      const audit = await f.prisma.auditEvent.findMany({ where: { resourceId: rental }, orderBy: { at: 'asc' } });
      expect(audit.map((a) => a.action)).toEqual(['fleetContract.activate', 'fleetContract.close']);
    });

    it('a sale leaves the machine sold and cancelling it brings it back', async () => {
      const sale = (await as('contaA').post('/fleet/contracts', { machineId: forklift, customerId: customer, type: 'SALE', startDate: '2027-03-01', amount: '12500' }).expect(201)).body;
      expect(sale).toMatchObject({ billingPeriod: 'ONE_OFF', expectedTotal: '12500.00', endDate: null });
      await as('contaA').post(`/fleet/contracts/${sale.id}/activate`).expect(200);
      expect((await as('recepA').get(`/fleet/machines/${forklift}`).expect(200)).body.status).toBe('SOLD');
      await as('recepA').post('/fleet/contracts', { machineId: forklift, customerId: customer, type: 'RENTAL', startDate: '2027-06-01', amount: '60' }).expect(422);
      await as('contaA').post(`/fleet/contracts/${sale.id}/cancel`, { reason: 'El cliente se echa atrás' }).expect(200);
      expect((await as('recepA').get(`/fleet/machines/${forklift}`).expect(200)).body.status).toBe('AVAILABLE');
    });

    it('monthly full-service lease with a total by months', async () => {
      const tp = (await as('recepA').get('/fleet/machines?q=TP-001').expect(200)).body.items[0].id;
      const res = await as('recepA')
        .post('/fleet/contracts', { machineId: tp, customerId: customer, type: 'RENTING', startDate: '2027-01-01', endDate: '2029-12-31', amount: '180', includesMaintenance: true, financeCompany: 'Financiera Ejemplo' })
        .expect(201);
      expect(res.body).toMatchObject({ billingPeriod: 'MONTH', expectedTotal: '6480.00', includesMaintenance: true });
    });

    it("generates the contract's PDF to view or download", async () => {
      const res = await as('contaA').get(`/fleet/contracts/${rental}/pdf`).buffer(true).expect(200);
      expect(res.headers['content-type']).toBe('application/pdf');
      expect(res.headers['content-disposition']).toBe('inline; filename="CF-00001.pdf"');
      expect(Buffer.from(res.body).subarray(0, 5).toString()).toBe('%PDF-');
      const dl = await as('contaA').get(`/fleet/contracts/${rental}/pdf?download=1`).expect(200);
      expect(dl.headers['content-disposition']).toBe('attachment; filename="CF-00001.pdf"');
      await as('mecA').get(`/fleet/contracts/${rental}/pdf`).expect(403);
      await as('adminB').get(`/fleet/contracts/${rental}/pdf`).expect(404);
    });

    it('filters by type, status and machine', async () => {
      expect((await as('recepA').get('/fleet/contracts?type=RENTING').expect(200)).body.total).toBe(1);
      expect((await as('recepA').get(`/fleet/contracts?machineId=${forklift}&status=CLOSED`).expect(200)).body.items[0].id).toBe(rental);
      expect((await as('recepA').get('/fleet/contracts?q=CF-1').expect(200)).body.items[0].id).toBe(rental);
      await as('adminB').get(`/fleet/contracts/${rental}`).expect(404);
    });
  });
});
