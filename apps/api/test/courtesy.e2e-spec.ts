import { createTenantFixture } from './fixtures.js';

describe('Courtesy vehicles (e2e)', () => {
  let f: Awaited<ReturnType<typeof createTenantFixture>>;
  const cookies: Record<string, string> = {};
  let customer: string;
  let otherCustomer: string;
  let workOrder: string;
  let car: string;

  beforeAll(async () => {
    f = await createTenantFixture({
      adminA: [['A', 'ADMIN']],
      recepA: [['A', 'RECEPTION']],
      contaA: [['A', 'ACCOUNTING']],
      mecA: [['A', 'MECHANIC']],
      adminB: [['B', 'ADMIN']],
    });
    for (const name of ['adminA', 'recepA', 'contaA', 'mecA', 'adminB']) cookies[name] = await f.login(name);
    customer = (await as('recepA').post('/customers', { name: 'Cliente Sustitución' }).expect(201)).body.id;
    otherCustomer = (await as('recepA').post('/customers', { name: 'Otro Cliente' }).expect(201)).body.id;
    const vehicle = (await as('recepA').post('/vehicles', { customerId: customer, plate: '1111SUS', make: 'Seat', model: 'León' }).expect(201)).body.id;
    workOrder = (await as('recepA').post('/work-orders', { vehicleId: vehicle, complaint: 'Embrague' }).expect(201)).body.id;
  });

  afterAll(() => f.cleanup());

  const as = (name: string) => ({
    get: (url: string) => f.http().get(`/api/v1${url}`).set('Cookie', cookies[name]),
    post: (url: string, body: object) => f.http().post(`/api/v1${url}`).set('Cookie', cookies[name]).send(body),
    patch: (url: string, body: object) => f.http().patch(`/api/v1${url}`).set('Cookie', cookies[name]).send(body),
    delete: (url: string) => f.http().delete(`/api/v1${url}`).set('Cookie', cookies[name]),
  });

  it('registers cars only with fleet permission and normalises the plate', async () => {
    await as('recepA').post('/courtesy-vehicles', { plate: '2222 SUS', make: 'Fiat', model: 'Panda' }).expect(403);
    await as('mecA').get('/courtesy-vehicles').expect(403);
    const res = await as('adminA').post('/courtesy-vehicles', { plate: '2222-sus', make: 'Fiat', model: 'Panda', odometer: 1000, fuelType: 'PETROL' }).expect(201);
    car = res.body.id;
    expect(res.body).toMatchObject({ plate: '2222SUS', state: 'AVAILABLE', odometer: 1000, currentLoan: null });
    await as('adminA').post('/courtesy-vehicles', { plate: '2222SUS', make: 'X', model: 'Y' }).expect(409);
    await as('contaA').get(`/courtesy-vehicles/${car}`).expect(200);
  });

  it('another workshop neither sees nor lends cars that are not its own', async () => {
    await as('adminB').get(`/courtesy-vehicles/${car}`).expect(404);
    const customerB = (await as('adminB').post('/customers', { name: 'Cliente B' }).expect(201)).body.id;
    await as('adminB').post('/courtesy-loans', { courtesyVehicleId: car, customerId: customerB, startFuel: 50 }).expect(404);
    await as('adminA').post('/courtesy-loans', { courtesyVehicleId: car, customerId: customerB, startFuel: 50 }).expect(404);
  });

  it('lends with the work order, takes its holder and does not lend the same car twice', async () => {
    await as('recepA').post('/courtesy-loans', { courtesyVehicleId: car, workOrderId: workOrder, customerId: otherCustomer, startFuel: 50 }).expect(422);
    await as('recepA').post('/courtesy-loans', { courtesyVehicleId: car, startFuel: 50 }).expect(400);
    await as('recepA').post('/courtesy-loans', { courtesyVehicleId: car, customerId: customer, startFuel: 50, startOdometer: 10 }).expect(422);
    const expectedReturnAt = new Date(Date.now() - 60_000).toISOString();
    const loan = await as('recepA')
      .post('/courtesy-loans', { courtesyVehicleId: car, workOrderId: workOrder, startFuel: 75, startAt: new Date(Date.now() - 3600_000).toISOString(), expectedReturnAt })
      .expect(201);
    expect(loan.body).toMatchObject({ customerId: customer, customerName: 'Cliente Sustitución', startOdometer: 1000, workOrderCode: 'OT-00001', overdue: true });

    const again = await as('recepA').post('/courtesy-loans', { courtesyVehicleId: car, customerId: otherCustomer, startFuel: 50 }).expect(409);
    expect(again.body.message).toContain('Cliente Sustitución');

    const detail = await as('recepA').get(`/courtesy-vehicles/${car}`).expect(200);
    expect(detail.body).toMatchObject({ state: 'ON_LOAN', currentLoan: { id: loan.body.id } });
    const summary = await as('contaA').get('/courtesy-vehicles/summary').expect(200);
    expect(summary.body).toMatchObject({ states: { ON_LOAN: 1, AVAILABLE: 0 }, overdue: 1 });
    const byState = await as('recepA').get('/courtesy-vehicles?state=AVAILABLE').expect(200);
    expect(byState.body.total).toBe(0);
    const byCustomer = await as('recepA').get('/courtesy-vehicles?q=sustituci').expect(200);
    expect(byCustomer.body.total).toBe(1);

    await as('adminA').patch(`/courtesy-vehicles/${car}`, { status: 'MAINTENANCE' }).expect(409);
    await as('adminA').delete(`/courtesy-vehicles/${car}`).expect(409);
  });

  it('collects the car, takes the km to the car and does not close twice', async () => {
    const [open] = (await as('recepA').get(`/courtesy-loans?courtesyVehicleId=${car}&open=true`).expect(200)).body.items;
    await as('recepA').post(`/courtesy-loans/${open.id}/return`, { endOdometer: 900, endFuel: 50 }).expect(422);
    await as('contaA').post(`/courtesy-loans/${open.id}/return`, { endOdometer: 1250, endFuel: 50 }).expect(403);
    const closed = await as('recepA').post(`/courtesy-loans/${open.id}/return`, { endOdometer: 1250, endFuel: 25, returnNotes: 'Rayón puerta' }).expect(201);
    expect(closed.body).toMatchObject({ endOdometer: 1250, endFuel: 25, overdue: false });
    expect(closed.body.closedByName).toBeTruthy();
    await as('recepA').post(`/courtesy-loans/${open.id}/return`, { endOdometer: 1300, endFuel: 25 }).expect(409);

    const detail = await as('recepA').get(`/courtesy-vehicles/${car}`).expect(200);
    expect(detail.body).toMatchObject({ state: 'AVAILABLE', odometer: 1250, currentLoan: null });
    const history = await as('recepA').get(`/courtesy-loans?courtesyVehicleId=${car}&open=false`).expect(200);
    expect(history.body.total).toBe(1);
  });

  it('a car in the workshop or retired is not lent, and a retired one is not listed by default', async () => {
    await as('adminA').patch(`/courtesy-vehicles/${car}`, { status: 'MAINTENANCE' }).expect(200);
    await as('recepA').post('/courtesy-loans', { courtesyVehicleId: car, customerId: customer, startFuel: 50 }).expect(409);
    await as('adminA').patch(`/courtesy-vehicles/${car}`, { status: 'RETIRED' }).expect(200);
    expect((await as('recepA').get('/courtesy-vehicles').expect(200)).body.total).toBe(0);
    expect((await as('recepA').get('/courtesy-vehicles?state=RETIRED').expect(200)).body.total).toBe(1);
  });

  it('deletes a car that was never lent', async () => {
    const id = (await as('adminA').post('/courtesy-vehicles', { plate: '3333SUS', make: 'Kia', model: 'Picanto' }).expect(201)).body.id;
    await as('adminA').delete(`/courtesy-vehicles/${id}`).expect(204);
  });
});
