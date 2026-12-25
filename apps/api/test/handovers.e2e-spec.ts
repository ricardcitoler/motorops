import QRCode from 'qrcode';
import { createTenantFixture } from './fixtures.js';

// Rental delivery and return (docs/adr/0052).
describe('Delivery and return of a machine (e2e)', () => {
  let f: Awaited<ReturnType<typeof createTenantFixture>>;
  const cookies: Record<string, string> = {};
  let machine: string;
  let contract: string;
  let image: string;

  const as = (name: string) => ({
    get: (url: string) => f.http().get(`/api/v1${url}`).set('Cookie', cookies[name]),
    post: (url: string, body: object = {}) => f.http().post(`/api/v1${url}`).set('Cookie', cookies[name]).send(body),
    put: (url: string, body: object) => f.http().put(`/api/v1${url}`).set('Cookie', cookies[name]).send(body),
    patch: (url: string, body: object) => f.http().patch(`/api/v1${url}`).set('Cookie', cookies[name]).send(body),
    delete: (url: string) => f.http().delete(`/api/v1${url}`).set('Cookie', cookies[name]),
  });
  const url = (kind: string) => `/fleet/contracts/${contract}/handovers/${kind}`;
  const sign = (who: string, kind: string) => as(who).post(`${url(kind)}/signature`, { signerName: 'Ana Pérez', image });
  const photo = (id: string) => f.http().post('/api/v1/attachments').set('Cookie', cookies.recepA).field('handoverId', id).attach('file', Buffer.from(image.split(',')[1], 'base64'), 'golpe.png');

  beforeAll(async () => {
    f = await createTenantFixture({ recepA: [['A', 'RECEPTION']], jefeA: [['A', 'WORKSHOP_MANAGER']], mecA: [['A', 'MECHANIC']], adminB: [['B', 'ADMIN']] });
    for (const name of ['recepA', 'jefeA', 'mecA', 'adminB']) cookies[name] = await f.login(name);
    image = `data:image/png;base64,${(await QRCode.toBuffer('firma')).toString('base64')}`;
    const customerId = (await as('recepA').post('/customers', { name: 'Logística Entrega' }).expect(201)).body.id;
    machine = (await as('jefeA').post('/fleet/machines', { code: 'CE-700', category: 'FORKLIFT', make: 'Linde', model: 'E20', hourMeter: 1000 }).expect(201)).body.id;
    contract = (await as('recepA').post('/fleet/contracts', { machineId: machine, customerId, type: 'RENTAL', startDate: '2027-01-04', amount: '60', billingPeriod: 'DAY' }).expect(201)).body.id;
  });

  afterAll(() => f.cleanup());

  it('validates the list and who can do it', async () => {
    const ok = { checks: [{ point: 'forks', result: 'OK' }] };
    await as('mecA').put(url('DELIVERY'), ok).expect(403);
    await as('adminB').put(url('DELIVERY'), ok).expect(404);
    await as('recepA').put(url('OTRA'), ok).expect(400);
    await as('recepA').put(url('DELIVERY'), { checks: [] }).expect(400);
    await as('recepA').put(url('DELIVERY'), { checks: [ok.checks[0], ok.checks[0]] }).expect(400);
    // Without a delivery there is no return, and without checking there is no signature.
    await as('recepA').put(url('RETURN'), ok).expect(409);
    await sign('recepA', 'DELIVERY').expect(409);
  });

  it('the delivery stores hours, damage and photos, and once signed it does not change', async () => {
    const body = { hourMeter: 1010, checks: [{ point: 'forks', result: 'OK' }, { point: 'bodywork', result: 'DAMAGED', note: 'Rozadura trasera' }] };
    await as('recepA').put(url('DELIVERY'), { checks: [{ point: 'keys', result: 'OK' }] }).expect(200);
    const saved = (await as('jefeA').put(url('DELIVERY'), body).expect(200)).body;
    expect(saved).toMatchObject({ kind: 'DELIVERY', hourMeter: 1010, signature: null, checks: [{ point: 'forks' }, { point: 'bodywork', note: 'Rozadura trasera' }] });
    const picture = (await photo(saved.id).expect(201)).body.id;
    await as('mecA').get(`/attachments/${picture}`).expect(404);
    await as('adminB').get(`/attachments?handoverId=${saved.id}`).expect(404);

    const both = await Promise.all([sign('recepA', 'DELIVERY'), sign('recepA', 'DELIVERY')]);
    expect(both.map((r) => r.status).sort()).toEqual([201, 409]);
    await as('recepA').put(url('DELIVERY'), body).expect(409);
    await photo(saved.id).expect(409);
    await as('recepA').delete(`/attachments/${picture}`).expect(409);
    await expect(f.prisma.fleetHandover.update({ where: { id: saved.id }, data: { hourMeter: 1 } })).rejects.toThrow();
    const pdf = await as('recepA').get(`${url('DELIVERY')}/pdf`).expect(200);
    expect(pdf.headers['content-type']).toContain('application/pdf');
    await as('adminB').get(`${url('DELIVERY')}/pdf`).expect(404);

    expect((await as('recepA').post(`/fleet/contracts/${contract}/activate`).expect(200)).body.hourMeterStart).toBe(1010);
  });

  it('on return the hours go to the closing and the machine is left to be checked', async () => {
    const checks = [{ point: 'forks', result: 'DAMAGED', note: 'Punta doblada' }, { point: 'bodywork', result: 'DAMAGED' }];
    await as('recepA').put(url('RETURN'), { hourMeter: 1000, checks }).expect(422);
    await as('recepA').put(url('RETURN'), { hourMeter: 1090, checks }).expect(200);
    expect((await as('recepA').post(`/fleet/contracts/${contract}/close`, { endDate: '2027-01-20' }).expect(200)).body.hourMeterEnd).toBe(1090);
    const get = async () => (await as('recepA').get(`/fleet/machines/${machine}`).expect(200)).body;
    expect(await get()).toMatchObject({ status: 'REVIEW', hourMeter: 1090, currentContract: null });

    // While to be checked it cannot be rented again.
    const { customerId } = (await as('recepA').get(`/fleet/contracts/${contract}`).expect(200)).body;
    const next = (await as('recepA').post('/fleet/contracts', { machineId: machine, customerId, type: 'RENTAL', startDate: '2027-02-01', amount: '60' }).expect(201)).body.id;
    await as('recepA').post(`/fleet/contracts/${next}/activate`).expect(409);

    // Recording and closing a breakdown without starting it does not count as the check; repairing it in the workshop does.
    const repair = async (start: boolean) => {
      const { id } = (await as('mecA').post('/fleet/interventions', { machineId: machine, kind: 'REPAIR', place: 'WORKSHOP', fault: 'Horquilla doblada' }).expect(201)).body;
      if (start) await as('mecA').post(`/fleet/interventions/${id}/start`).expect(201);
      if (start) expect((await get()).status).toBe('MAINTENANCE');
      await as('mecA').post(`/fleet/interventions/${id}/complete`, { work: 'Hecho', idempotencyKey: crypto.randomUUID() }).expect(201);
    };
    await repair(false);
    expect((await get()).status).toBe('REVIEW');
    await repair(true);
    expect((await get()).status).toBe('AVAILABLE');
    await as('recepA').post(`/fleet/contracts/${next}/activate`).expect(200);

    // The closed contract's return can still be completed and signed.
    await as('recepA').put(url('RETURN'), { hourMeter: 1095, checks }).expect(200);
    await sign('jefeA', 'RETURN').expect(201);
    expect((await as('recepA').get(`/fleet/contracts/${contract}`).expect(200)).body.hourMeterEnd).toBe(1095);
    expect((await as('recepA').get(`/fleet/contracts/${contract}/handovers`).expect(200)).body.map((h: { kind: string }) => h.kind)).toEqual(['DELIVERY', 'RETURN']);
  });
});
