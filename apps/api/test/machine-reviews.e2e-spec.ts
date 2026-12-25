import { createTenantFixture } from './fixtures.js';

// Periodic forklift review (docs/adr/0055).
describe('Periodic review of a forklift (e2e)', () => {
  let f: Awaited<ReturnType<typeof createTenantFixture>>;
  const cookies: Record<string, string> = {};
  let machineId: string;
  const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
  const as = (name: string) => ({
    get: (url: string) => f.http().get(`/api/v1${url}`).set('Cookie', cookies[name]),
    post: (url: string, body: object = {}) => f.http().post(`/api/v1${url}`).set('Cookie', cookies[name]).send(body),
    put: (url: string, body: object) => f.http().put(`/api/v1${url}`).set('Cookie', cookies[name]).send(body),
    delete: (url: string) => f.http().delete(`/api/v1${url}`).set('Cookie', cookies[name]),
  });
  const checks = [{ point: 'chains', result: 'OK' }, { point: 'serviceBrake', result: 'DEFECT', note: 'Frena tarde' }];
  const today = async (id: string) => (await as('mecA').get('/reports/today').expect(200)).body.machines.items.filter((m: { machineId: string; vehicleId: string; kind: string }) => m.kind === 'CHECK' && (m.machineId === id || m.vehicleId === id));

  beforeAll(async () => {
    f = await createTenantFixture({ jefeA: [['A', 'WORKSHOP_MANAGER']], mecA: [['A', 'MECHANIC']], contaA: [['A', 'ACCOUNTING']], recepA: [['A', 'RECEPTION']], adminB: [['B', 'ADMIN']] });
    for (const name of ['jefeA', 'mecA', 'contaA', 'recepA', 'adminB']) cookies[name] = await f.login(name);
    machineId = (await as('jefeA').post('/fleet/machines', { code: 'R-1', category: 'FORKLIFT', make: 'Linde', model: 'E20', hourMeter: 100 }).expect(201)).body.id;
  });
  afterAll(() => f.cleanup());

  it('only one is opened, filled in, finished and then no longer changes', async () => {
    await as('contaA').post('/fleet/reviews', { machineId }).expect(403);
    await as('adminB').post('/fleet/reviews', { machineId }).expect(404);
    await as('mecA').post('/fleet/reviews', {}).expect(400);
    const both = await Promise.all([as('mecA').post('/fleet/reviews', { machineId }), as('jefeA').post('/fleet/reviews', { machineId })]);
    expect(both.map((r) => r.status)).toEqual([201, 201]);
    expect(both[0].body.id).toBe(both[1].body.id);
    const url = `/fleet/reviews/${both[0].body.id}`;

    await as('mecA').post(`${url}/close`, { verdict: 'FIT' }).expect(409);
    await as('mecA').put(url, { checks: [checks[0], checks[0]] }).expect(400);
    await as('adminB').put(url, { checks }).expect(404);
    await as('mecA').put(url, { hourMeter: 150, checks }).expect(200);
    await as('mecA').get(`${url}/pdf`).expect(409);
    await as('mecA').post(`${url}/close`, { verdict: 'UNFIT', nextDueOn: day(-1) }).expect(422);
    const ends = await Promise.all([as('mecA').post(`${url}/close`, { verdict: 'UNFIT', nextDueOn: day(10) }), as('jefeA').post(`${url}/close`, { verdict: 'UNFIT', nextDueOn: day(10) })]);
    expect(ends.map((r) => r.status).sort()).toEqual([200, 409]);

    // It cannot work: nobody rents it until it is looked at. The hours go up to its record.
    expect((await as('mecA').get(`/fleet/machines/${machineId}`).expect(200)).body).toMatchObject({ status: 'REVIEW', hourMeter: 150 });
    await as('mecA').put(url, { checks }).expect(409);
    await as('mecA').delete(url).expect(409);
    await expect(f.prisma.machineReview.update({ where: { id: both[0].body.id }, data: { remarks: 'x' } })).rejects.toThrow();
    const pdf = await as('contaA').get(`${url}/pdf`).expect(200);
    expect(pdf.headers['content-type']).toContain('application/pdf');
    await as('adminB').get(`${url}/pdf`).expect(404);
    expect((await as('contaA').get(`/fleet/reviews?machineId=${machineId}`).expect(200)).body).toMatchObject([{ verdict: 'UNFIT', nextDueOn: day(10), checks }]);
    expect(await today(machineId)).toMatchObject([{ plannedFor: day(10), overdue: false }]);
  });

  it("the next sheet replaces the previous one's warning, and a half-done one is discarded", async () => {
    const { id } = (await as('mecA').post('/fleet/reviews', { machineId }).expect(201)).body;
    expect(await today(machineId)).toHaveLength(1);
    await as('mecA').put(`/fleet/reviews/${id}`, { checks: [checks[0]] }).expect(200);
    await as('mecA').post(`/fleet/reviews/${id}/close`, { verdict: 'FIT', nextDueOn: day(300) }).expect(200);
    expect(await today(machineId)).toEqual([]);
    const draft = (await as('mecA').post('/fleet/reviews', { machineId }).expect(201)).body.id;
    await as('mecA').delete(`/fleet/reviews/${draft}`).expect(204);
    await as('mecA').get(`/fleet/reviews/${draft}`).expect(404);
  });

  it("also for a customer's forklift, not for a car", async () => {
    const customerId = (await as('recepA').post('/customers', { name: 'Almacenes Revisión' }).expect(201)).body.id;
    const vehicleId = (await as('recepA').post('/vehicles', { customerId, kind: 'MACHINE', vin: 'SERIE-77', make: 'Still', model: 'RX20', odometer: 900 }).expect(201)).body.id;
    const car = (await as('recepA').post('/vehicles', { customerId, plate: '7788RVV', make: 'Seat', model: 'Ibiza' }).expect(201)).body.id;
    await as('mecA').post('/fleet/reviews', { vehicleId: car }).expect(422);
    const review = (await as('mecA').post('/fleet/reviews', { vehicleId }).expect(201)).body;
    expect(review).toMatchObject({ customerName: 'Almacenes Revisión', hourMeter: 900, tag: 'SERIE-77' });
    await as('mecA').put(`/fleet/reviews/${review.id}`, { hourMeter: 950, checks: [checks[0]] }).expect(200);
    await as('mecA').post(`/fleet/reviews/${review.id}/close`, { verdict: 'FIT', nextDueOn: day(5) }).expect(200);
    expect((await as('recepA').get(`/vehicles/${vehicleId}`).expect(200)).body.odometer).toBe(950);
    expect(await today(vehicleId)).toMatchObject([{ code: 'SERIE-77', machineId: null, vehicleId }]);
  });
});
