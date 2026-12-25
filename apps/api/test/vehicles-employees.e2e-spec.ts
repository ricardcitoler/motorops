import { createTenantFixture } from './fixtures.js';

describe('Vehicles and employees (e2e)', () => {
  let f: Awaited<ReturnType<typeof createTenantFixture>>;
  const cookies: Record<string, string> = {};

  beforeAll(async () => {
    f = await createTenantFixture({
      adminA: [['A', 'ADMIN']],
      recepA: [['A', 'RECEPTION']],
      jefeA: [['A', 'WORKSHOP_MANAGER']],
      contaA: [['A', 'ACCOUNTING']],
      mecA: [['A', 'MECHANIC']],
      adminB: [['B', 'ADMIN']],
      recepB: [['B', 'RECEPTION']],
    });
    for (const name of ['adminA', 'recepA', 'jefeA', 'contaA', 'mecA', 'adminB', 'recepB']) {
      cookies[name] = await f.login(name);
    }
  });

  afterAll(() => f.cleanup());

  const as = (name: string) => ({
    get: (url: string) => f.http().get(`/api/v1${url}`).set('Cookie', cookies[name]),
    post: (url: string, body: object) => f.http().post(`/api/v1${url}`).set('Cookie', cookies[name]).send(body),
    patch: (url: string, body: object) => f.http().patch(`/api/v1${url}`).set('Cookie', cookies[name]).send(body),
  });

  describe('vehicles', () => {
    let customerA: string;
    let vehicleA: string;
    const vin = 'VF1KW0B0123456789';

    beforeAll(async () => {
      customerA = (await as('recepA').post('/customers', { name: 'Cliente A' }).expect(201)).body.id;
    });

    it('normalises the plate and rejects duplicates within the workshop', async () => {
      const res = await as('recepA')
        .post('/vehicles', { customerId: customerA, plate: '1234-bcd', vin, make: 'Renault', model: 'Kangoo', year: 2019, odometer: 1000 })
        .expect(201);
      vehicleA = res.body.id;
      expect(res.body).toMatchObject({ plate: '1234BCD', customerName: 'Cliente A' });

      await as('recepA').post('/vehicles', { customerId: customerA, plate: '1234 BCD', make: 'X', model: 'Y' }).expect(409);
      await as('recepA').post('/vehicles', { customerId: customerA, plate: '9999ZZZ', vin, make: 'X', model: 'Y' }).expect(409);
    });

    it('the same plate can exist in another workshop', async () => {
      const customerB = (await as('recepB').post('/customers', { name: 'Cliente B' }).expect(201)).body.id;
      await as('recepB').post('/vehicles', { customerId: customerB, plate: '1234BCD', vin, make: 'Seat', model: 'Ibiza' }).expect(201);
    });

    it('another workshop neither sees nor assigns vehicles or customers that are not its own', async () => {
      await as('recepB').get(`/vehicles/${vehicleA}`).expect(404);
      await as('recepB').patch(`/vehicles/${vehicleA}`, { odometer: 5 }).expect(404);
      await as('recepB').post('/vehicles', { customerId: customerA, plate: '7777AAA', make: 'X', model: 'Y' }).expect(404);
      const list = await as('recepB').get(`/vehicles?customerId=${customerA}`).expect(200);
      expect(list.body.total).toBe(0);
    });

    it('searches by plate in any format and filters by customer', async () => {
      const byPlate = await as('jefeA').get('/vehicles?q=1234-b').expect(200);
      expect(byPlate.body.items.map((v: { id: string }) => v.id)).toEqual([vehicleA]);
      const byCustomer = await as('contaA').get(`/vehicles?customerId=${customerA}`).expect(200);
      expect(byCustomer.body.total).toBe(1);
    });

    it('validates data and permissions', async () => {
      await as('recepA').post('/vehicles', { customerId: customerA, plate: '1', make: 'X', model: 'Y' }).expect(400);
      await as('recepA').patch(`/vehicles/${vehicleA}`, { odometer: -1 }).expect(400);
      await as('recepA').patch(`/vehicles/${vehicleA}`, { vin: 'CORTO' }).expect(400);
      await as('mecA').get('/vehicles').expect(403);
      await as('contaA').post('/vehicles', { customerId: customerA, plate: '8888BBB', make: 'X', model: 'Y' }).expect(403);
    });
  });

  describe("customers' machines (docs/adr/0050)", () => {
    const forklift = { kind: 'MACHINE', make: 'Toyota', model: '8FBE15', odometer: 6120 };
    let customerId: string;
    let id: string;

    beforeAll(async () => {
      customerId = (await as('recepA').post('/customers', { name: 'Almacenes A' }).expect(201)).body.id;
    });

    it('they are registered without a plate, with their serial number, unique within the make', async () => {
      await as('recepA').post('/vehicles', { ...forklift, customerId }).expect(400);
      const res = await as('recepA').post('/vehicles', { ...forklift, customerId, vin: 'e508-12345' }).expect(201);
      id = res.body.id;
      expect(res.body).toMatchObject({ kind: 'MACHINE', plate: null, vin: 'E508-12345', odometer: 6120 });
      await as('recepA').post('/vehicles', { ...forklift, make: 'TOYOTA', customerId, vin: 'E508-12345' }).expect(409);
      await as('recepA').post('/vehicles', { ...forklift, make: 'Linde', customerId, vin: 'E508-12345' }).expect(201);
      // Two without a plate do not clash with each other, and an unregistered car gets in with its VIN.
      await as('recepA').post('/vehicles', { make: 'Seat', model: 'León', plate: '' }).expect(400);
      await as('recepA').post('/vehicles', { make: 'Seat', model: 'León', vin: 'VSSZZZKLZLR000001' }).expect(201);
      await as('recepA').post('/vehicles', { make: 'Seat', model: 'León', vin: 'E508-12345' }).expect(400);
    });

    it('it is never left unidentified when editing it', async () => {
      await as('recepA').patch(`/vehicles/${id}`, { vin: null }).expect(400);
      await as('recepA').patch(`/vehicles/${id}`, { kind: 'VEHICLE' }).expect(400);
      expect((await as('recepA').patch(`/vehicles/${id}`, { odometer: 6130, itvDueDate: null }).expect(200)).body).toMatchObject({ kind: 'MACHINE', vin: 'E508-12345', odometer: 6130 });
    });

    it('it is filtered, searched by its serial number and repaired with its work order and quote', async () => {
      const machines = await as('recepA').get('/vehicles?kind=MACHINE&q=e508-12345&sort=plate').expect(200);
      expect(machines.body.total).toBe(2);
      const wo = (await as('jefeA').post('/work-orders', { vehicleId: id, complaint: 'No eleva', odometerIn: 6200 }).expect(201)).body;
      expect(wo).toMatchObject({ plate: null, serial: 'E508-12345', vehicleKind: 'MACHINE', odometerIn: 6200 });
      expect((await as('recepA').get(`/vehicles/${id}`).expect(200)).body.odometer).toBe(6200);
      expect((await as('jefeA').get('/work-orders?q=e508-12345').expect(200)).body.total).toBe(1);
      const { hits } = (await as('jefeA').get('/search?q=e508-12345').expect(200)).body;
      expect(hits).toEqual(expect.arrayContaining([expect.objectContaining({ kind: 'vehicle', id, title: 'E508-12345' }), expect.objectContaining({ kind: 'workOrder', id: wo.id })]));
      await as('jefeA').post(`/work-orders/${wo.id}/tasks`, { description: 'Cambiar retén del mástil', estimatedMinutes: 60 }).expect(201);
      await as('jefeA').post(`/work-orders/${wo.id}/transitions`, { to: 'DIAGNOSIS' }).expect(201);
      const quote = (await as('jefeA').post(`/work-orders/${wo.id}/quotes`, {}).expect(201)).body;
      expect(quote).toMatchObject({ plate: null, serial: 'E508-12345' });
      const { publicUrl } = (await as('jefeA').post(`/quotes/${quote.id}/send`, {}).expect(201)).body;
      const seen = await f.http().get(`/api/v1/public/quotes/${publicUrl.split('/').pop()}`).expect(200);
      expect(seen.body).toMatchObject({ plate: null, serial: 'E508-12345', vehicle: 'Toyota 8FBE15' });
    });
  });

  describe('employees', () => {
    let employeeId: string;

    it('the administrator registers employees with a decimal cost', async () => {
      const res = await as('adminA')
        .post('/employees', { code: 'e01', name: 'Mecánico A', hourlyCost: '18.5', membershipId: f.memberships.mecA })
        .expect(201);
      employeeId = res.body.id;
      expect(res.body).toMatchObject({ code: 'E01', hourlyCost: '18.50', active: true });
      await as('adminA').post('/employees', { code: 'E01', name: 'Otro', hourlyCost: '10' }).expect(409);
      await as('adminA').post('/employees', { code: 'E02', name: 'Otro', hourlyCost: '-1' }).expect(400);
      await as('adminA').post('/employees', { code: 'E03', name: 'Otro', hourlyCost: '1.005' }).expect(400);
    });

    it('only the administrator and the office see the hourly cost', async () => {
      const jefe = await as('jefeA').get(`/employees/${employeeId}`).expect(200);
      expect(jefe.body.hourlyCost).toBeNull();
      const conta = await as('contaA').get('/employees').expect(200);
      expect(conta.body.items[0].hourlyCost).toBe('18.50');
      await as('recepA').get('/employees').expect(403);
      await as('mecA').get('/employees').expect(403);
      await as('jefeA').patch(`/employees/${employeeId}`, { hourlyCost: '99' }).expect(403);
    });

    it("a user from another workshop cannot be linked nor can other workshops' employees be seen", async () => {
      await as('adminB').post('/employees', { code: 'E01', name: 'B', hourlyCost: '10', membershipId: f.memberships.mecA }).expect(404);
      await as('adminB').get(`/employees/${employeeId}`).expect(404);
    });

    it('is deactivated instead of deleted', async () => {
      const res = await as('adminA').patch(`/employees/${employeeId}`, { active: false }).expect(200);
      expect(res.body.active).toBe(false);
    });
  });
});
