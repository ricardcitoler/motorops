import type { AbsenceDto, TimeOffDto } from '@motorops/shared';
import { createTenantFixture } from './fixtures.js';

describe('Holidays, absences and closing days (e2e)', () => {
  let f: Awaited<ReturnType<typeof createTenantFixture>>;
  const cookies: Record<string, string> = {};
  const employee: Record<string, string> = {};
  let asked: AbsenceDto;

  const as = (name: string) => ({
    get: (url: string) => f.http().get(`/api/v1${url}`).set('Cookie', cookies[name]),
    post: (url: string, body: object = {}) => f.http().post(`/api/v1${url}`).set('Cookie', cookies[name]).send(body),
    put: (url: string, body: object) => f.http().put(`/api/v1${url}`).set('Cookie', cookies[name]).send(body),
    delete: (url: string) => f.http().delete(`/api/v1${url}`).set('Cookie', cookies[name]),
  });
  const list = async (name: string, from = '2027-01-01', to = '2027-12-31') => (await as(name).get(`/time-off?from=${from}&to=${to}`).expect(200)).body as TimeOffDto;
  const notices = async (name: string) => (await as(name).get('/staff-notices').expect(200)).body.items.map((n: { kind: string }) => n.kind) as string[];

  beforeAll(async () => {
    f = await createTenantFixture({ recepA: [['A', 'RECEPTION']], jefeA: [['A', 'WORKSHOP_MANAGER']], mecA: [['A', 'MECHANIC']], otroA: [['A', 'MECHANIC']], adminB: [['B', 'ADMIN']] });
    for (const name of ['recepA', 'jefeA', 'mecA', 'otroA', 'adminB']) cookies[name] = await f.login(name);
    for (const name of ['mecA', 'otroA']) {
      employee[name] = (await f.prisma.employee.create({ data: { organizationId: f.orgs.A, code: name, name, hourlyCost: '20', membershipId: f.memberships[name] } })).id;
    }
  });
  afterAll(() => f.cleanup());

  it('the mechanic asks for days and the manager is told; nobody else sees the reason', async () => {
    await as('jefeA').post('/time-off/absences', { kind: 'VACATION', startDate: '2027-08-02', endDate: '2027-08-06' }).expect(409); // no employee record
    await as('mecA').post('/time-off/absences', { employeeId: employee.otroA, kind: 'VACATION', startDate: '2027-08-02', endDate: '2027-08-06' }).expect(403);
    asked = (await as('mecA').post('/time-off/absences', { kind: 'VACATION', startDate: '2027-08-02', endDate: '2027-08-06', note: 'Boda' }).expect(201)).body;
    expect(asked).toMatchObject({ status: 'REQUESTED', mine: true, startDate: '2027-08-02', endDate: '2027-08-06', note: 'Boda' });
    expect(await notices('jefeA')).toEqual(['ABSENCE_REQUESTED']);
    expect((await list('jefeA')).absences).toMatchObject([{ employeeName: 'mecA', note: 'Boda', kind: 'VACATION' }]);
    expect((await list('recepA')).absences).toEqual([]); // it is not certain yet that they will be away
    expect((await list('otroA')).absences).toEqual([]);
    expect((await list('adminB')).absences).toEqual([]);
    // The last day requested overlaps the first.
    await as('mecA').post('/time-off/absences', { kind: 'LEAVE', startDate: '2027-08-06', endDate: '2027-08-06' }).expect(409);
  });

  it('only whoever organises shifts answers, once, and the front desk knows who is away but not why', async () => {
    await as('mecA').post(`/time-off/absences/${asked.id}/approve`).expect(403);
    await as('adminB').post(`/time-off/absences/${asked.id}/approve`).expect(404);
    const both = await Promise.all([as('jefeA').post(`/time-off/absences/${asked.id}/approve`), as('jefeA').post(`/time-off/absences/${asked.id}/reject`)]);
    expect(both.map((r) => r.status).sort()).toEqual([200, 409]);
    await f.prisma.absence.update({ where: { id: asked.id }, data: { status: 'APPROVED' } });
    expect((await list('recepA')).absences).toMatchObject([{ employeeName: 'mecA', kind: null, note: null, status: 'APPROVED' }]);
    expect((await list('recepA', '2027-08-07', '2027-08-31')).absences).toEqual([]);
    expect(await notices('mecA')).toHaveLength(1);
    // Once answered, the mechanic can no longer withdraw it.
    await as('mecA').delete(`/time-off/absences/${asked.id}`).expect(409);
    await as('otroA').delete(`/time-off/absences/${asked.id}`).expect(404);
    await as('jefeA').delete(`/time-off/absences/${asked.id}`).expect(204);
  });

  it('a request not approved leaves room for another', async () => {
    const days = { kind: 'LEAVE', startDate: '2027-09-01', endDate: '2027-09-01' };
    const { id } = (await as('otroA').post('/time-off/absences', days).expect(201)).body;
    await as('jefeA').post(`/time-off/absences/${id}/reject`, { note: 'Ese día hay entrega' }).expect(200);
    expect((await list('otroA')).absences).toMatchObject([{ status: 'REJECTED', decisionNote: 'Ese día hay entrega' }]);
    const second = (await as('otroA').post('/time-off/absences', days).expect(201)).body.id;
    await as('otroA').delete(`/time-off/absences/${second}`).expect(204);
  });

  it('closures take their times off the booking page and are not repeated', async () => {
    await as('mecA').post('/time-off/holidays', { date: '2027-08-16', name: 'Fiesta mayor' }).expect(403);
    expect((await as('jefeA').post('/time-off/holidays/national', { year: 2027 }).expect(201)).body).toEqual({ added: 10 });
    expect((await as('jefeA').post('/time-off/holidays/national', { year: 2027 }).expect(201)).body).toEqual({ added: 0 });
    expect((await list('mecA')).holidays).toHaveLength(10);
    expect((await list('adminB')).holidays).toEqual([]);

    await f.prisma.lift.create({ data: { organizationId: f.orgs.A, name: 'Elevador' } });
    const slug = `taller-${f.orgs.A.slice(0, 8)}`;
    await f.prisma.bookingSettings.create({ data: { organizationId: f.orgs.A, enabled: true, slug, weekDays: 7, noticeHours: 0, maxDays: 10 } });
    const page = async () => (await f.http().get(`/api/v1/public/bookings/${slug}`).expect(200)).body.days as { date: string; slots: string[] }[];
    const open = (await page()).at(-1)!;
    const added = (await as('jefeA').post('/time-off/holidays', { date: open.date, name: 'Inventario' }).expect(201)).body.added;
    expect((await page()).map((d) => d.date)).not.toContain(open.date);
    const request = { startAt: open.slots[0], name: 'Ana Prueba', phone: '600000000', email: 'ana@clientes.test', plate: '1234BCD', make: 'Seat', model: 'Ibiza', reason: 'Revisión' };
    if (added) {
      await f.http().post(`/api/v1/public/bookings/${slug}`).send(request).expect(409);
      const day = (await list('jefeA', open.date, open.date)).holidays[0];
      await as('jefeA').delete(`/time-off/holidays/${day.id}`).expect(204);
      expect((await page()).map((d) => d.date)).toContain(open.date);
    }
  });
});
