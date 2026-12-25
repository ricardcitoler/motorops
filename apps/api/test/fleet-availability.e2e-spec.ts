import { freeWindow, isBooked } from '@motorops/shared';
import { createTenantFixture } from './fixtures.js';

// Free machines and overdue rentals (docs/adr/0054).
describe('Fleet availability (e2e)', () => {
  let f: Awaited<ReturnType<typeof createTenantFixture>>;
  const cookies: Record<string, string> = {};
  const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
  const as = (name: string) => ({
    get: (url: string) => f.http().get(`/api/v1${url}`).set('Cookie', cookies[name]),
    post: (url: string, body: object = {}) => f.http().post(`/api/v1${url}`).set('Cookie', cookies[name]).send(body),
  });

  beforeAll(async () => {
    f = await createTenantFixture({ recepA: [['A', 'RECEPTION']], mecA: [['A', 'MECHANIC']], adminB: [['B', 'ADMIN']] });
    for (const name of ['recepA', 'mecA', 'adminB']) cookies[name] = await f.login(name);
  });
  afterAll(() => f.cleanup());

  it('the first gap skips back-to-back contracts and stops at the next one', () => {
    const b = [{ startDate: '2027-01-20', endDate: null }, { startDate: '2027-01-05', endDate: '2027-01-09' }, { startDate: '2027-01-10', endDate: '2027-01-12' }];
    expect(freeWindow(b, '2027-01-06')).toEqual({ freeFrom: '2027-01-13', freeUntil: '2027-01-19' });
    expect(freeWindow(b, '2027-01-01')).toEqual({ freeFrom: '2027-01-01', freeUntil: '2027-01-04' });
    expect(freeWindow(b, '2027-02-01')).toEqual({ freeFrom: null, freeUntil: null });
    expect(freeWindow([], '2027-02-01')).toEqual({ freeFrom: '2027-02-01', freeUntil: null });
    expect(isBooked(b, '2027-01-13', '2027-01-19')).toBe(false);
    expect(isBooked(b, '2027-01-13', '2027-01-20')).toBe(true);
  });

  it('shows what is booked, what has not come back and to each their own', async () => {
    const customerId = (await as('recepA').post('/customers', { name: 'Logística Libre' }).expect(201)).body.id;
    const machine = async (code: string) => (await as('recepA').post('/fleet/machines', { code, category: 'FORKLIFT', make: 'Linde', model: 'E20' }).expect(201)).body.id as string;
    const rent = async (machineId: string, startDate: string, endDate: string) =>
      (await as('recepA').post('/fleet/contracts', { machineId, customerId, type: 'RENTAL', startDate, endDate, amount: '60', billingPeriod: 'DAY' }).expect(201)).body.id as string;
    const [late, booked] = [await machine('L-1'), await machine('L-2')];
    await machine('L-3');
    const contract = await rent(late, day(-10), day(-3));
    await as('recepA').post(`/fleet/contracts/${contract}/activate`).expect(200);
    await rent(booked, day(5), day(9));

    const list = async (who: string, query = '') => (await as(who).get(`/fleet/availability${query}`).expect(200)).body;
    const all = await list('recepA');
    expect(all).toMatchObject([
      { code: 'L-1', freeFrom: null, bookings: [{ late: true, endDate: null, contract: { customerName: 'Logística Libre', endDate: day(-3) } }] },
      { code: 'L-2', freeUntil: day(4), bookings: [{ late: false }] },
      { code: 'L-3', freeUntil: null, bookings: [] },
    ]);
    const free = async (from: number, to: number) => (await list('recepA', `?from=${day(from)}&to=${day(to)}`)).map((m: { code: string }) => m.code);
    expect(await free(1, 4)).toEqual(['L-2', 'L-3']);
    expect(await free(4, 6)).toEqual(['L-3']);
    expect(await free(10, 20)).toEqual(['L-2', 'L-3']);

    // The mechanic sees the days, not with whom; another workshop, nothing.
    expect((await list('mecA')).flatMap((m: { bookings: { contract: unknown }[] }) => m.bookings.map((b) => b.contract))).toEqual([null, null]);
    expect(await list('adminB')).toEqual([]);

    const today = async (who: string) => (await as(who).get('/reports/today').expect(200)).body.machines.items;
    expect(await today('recepA')).toMatchObject([{ kind: 'RETURN', code: 'L-1', overdue: true, contract: { id: contract, customerName: 'Logística Libre' } }]);
    expect(await today('mecA')).toEqual([]);
  });
});
