import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTenantFixture } from './fixtures.js';

type Fixture = Awaited<ReturnType<typeof createTenantFixture>>;

describe('Online booking (e2e)', () => {
  let f: Fixture;
  const cookies: Record<string, string> = {};
  const as = (name: string) => {
    const send = (method: 'get' | 'post' | 'patch') => (path: string, body?: object) => f.http()[method](`/api/v1${path}`).set('Cookie', cookies[name]).send(body);
    return { get: send('get'), post: send('post'), patch: send('patch') };
  };
  const slug = `taller-${Date.now()}`;
  const settings = { enabled: true, slug, slotMinutes: 60, morningFrom: '09:00', morningUntil: '11:00', afternoonFrom: null, afternoonUntil: null, weekDays: 7, noticeHours: 24, maxDays: 10 };
  const page = async () => (await f.http().get(`/api/v1/public/bookings/${slug}`).expect(200)).body as { days: { date: string; slots: string[] }[] };
  // The per-IP limit is 8 requests an hour: each test uses its own, which the API accepts from the local proxy.
  let ip = 1;
  const ask = (body: object, from = `203.0.113.${ip++}`) => f.http().post(`/api/v1/public/bookings/${slug}`).set('X-Forwarded-For', from).send(body);
  const guest = (startAt: string, over: object = {}) => ({ startAt, name: 'Marta Internet', phone: '600 111 222', email: 'marta@tests.motorops.test', plate: '7788 kkk', make: 'Seat', model: 'Ateca', reason: 'Revisión anual', ...over });
  let slots: string[];

  beforeAll(async () => {
    f = await createTenantFixture({ adminA: [['A', 'ADMIN']], recepA: [['A', 'RECEPTION']], jefeA: [['A', 'WORKSHOP_MANAGER']], mecA: [['A', 'MECHANIC']], adminB: [['B', 'ADMIN']], recepB: [['B', 'RECEPTION']] });
    for (const name of ['adminA', 'recepA', 'jefeA', 'mecA', 'adminB', 'recepB']) cookies[name] = await f.login(name);
  });
  afterAll(() => f?.cleanup());

  it('turned off it does not exist; an administrator enables it and the address belongs to a single workshop', async () => {
    await f.http().get(`/api/v1/public/bookings/${slug}`).expect(404);
    expect((await as('adminA').get('/booking-settings').expect(200)).body).toMatchObject({ enabled: false, activeLifts: 0, slug: expect.stringMatching(/^test-a-/) });
    await as('recepA').patch('/booking-settings', settings).expect(403);
    await as('adminA').patch('/booking-settings', { ...settings, morningUntil: '08:00' }).expect(400);
    expect((await as('adminA').patch('/booking-settings', settings).expect(200)).body.url).toMatch(new RegExp(`/cita/${slug}$`));
    await as('adminB').patch('/booking-settings', settings).expect(409);
    expect((await page()).days).toEqual([]); // without lifts there are no slots
    await as('adminA').post('/lifts', { name: 'Elevador 1' }).expect(201);
    slots = (await page()).days.flatMap((d) => d.slots);
    expect(slots.length).toBeGreaterThan(10);
  });

  it('the page shows nothing about the workshop beyond its contact details and the times', async () => {
    const body = (await f.http().get(`/api/v1/public/bookings/${slug}`).expect(200)).body;
    expect(Object.keys(body).sort()).toEqual(['days', 'slotMinutes', 'workshop']);
    expect(Object.keys(body.workshop).sort()).toEqual(['address', 'email', 'logo', 'name', 'timezone']);
  });

  it('the front desk confirms: customer, vehicle and appointment are created, and the confirmation goes out', async () => {
    const answer = (await ask(guest(slots[0])).expect(201)).body;
    expect(answer).toEqual({ startAt: slots[0], endAt: new Date(Date.parse(slots[0]) + 3_600_000).toISOString() });
    await ask(guest(slots[0])).expect(201); // repeated: there are not two
    // The requested time is no longer offered, and another customer cannot request it.
    expect((await page()).days.flatMap((d) => d.slots)).not.toContain(slots[0]);
    await ask(guest(slots[0], { plate: '1111BBB', email: 'otro@tests.motorops.test' })).expect(409);

    await as('mecA').get('/booking-requests').expect(403);
    expect((await as('recepB').get('/booking-requests').expect(200)).body).toEqual([]);
    const list = (await as('recepA').get('/booking-requests').expect(200)).body;
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ plate: '7788KKK', vehicle: null, matchingCustomer: null, freeLift: { name: 'Elevador 1' } });
    expect((await as('recepA').get('/reports/overview?from=2027-01-01T00:00:00Z&to=2027-02-01T00:00:00Z').expect(200)).body.bookingRequests).toBe(1);

    const body = { startAt: list[0].startAt, endAt: list[0].endAt, reason: 'Revisión anual' };
    await as('recepB').post(`/booking-requests/${list[0].id}/confirm`, body).expect(404);
    await as('jefeA').post(`/booking-requests/${list[0].id}/confirm`, body).expect(403); // cannot create customers
    const both = await Promise.all([1, 2].map(() => as('recepA').post(`/booking-requests/${list[0].id}/confirm`, body)));
    expect(both.map((r) => r.status).sort()).toEqual([200, 409]);
    const appointment = both.find((r) => r.status === 200)!.body;
    expect(appointment).toMatchObject({ plate: '7788KKK', customerName: 'Marta Internet', liftName: 'Elevador 1', status: 'SCHEDULED' });
    expect(await f.prisma.customer.count({ where: { organizationId: f.orgs.A } })).toBe(1);
    expect(await f.prisma.messageDelivery.count({ where: { organizationId: f.orgs.A, type: 'APPOINTMENT_CONFIRMED', appointmentId: appointment.id } })).toBe(1);
    expect((await as('recepA').get('/booking-requests').expect(200)).body).toEqual([]);
    expect((await page()).days.flatMap((d) => d.slots)).not.toContain(slots[0]);
  });

  it("someone else's plate does not change owner nor is it given away to whoever types it", async () => {
    const owner = await f.prisma.customer.create({ data: { organizationId: f.orgs.A, name: 'Dueña Real' } });
    await f.prisma.vehicle.create({ data: { organizationId: f.orgs.A, customerId: owner.id, plate: '9999ZZZ', make: 'Audi', model: 'A3' } });
    const known = (await ask(guest(slots[1], { plate: '9999ZZZ', name: 'Curioso', email: 'curioso@tests.motorops.test' })).expect(201)).body;
    expect(Object.keys(known).sort()).toEqual(['endAt', 'startAt']);
    const [r] = (await as('recepA').get('/booking-requests').expect(200)).body;
    expect(r.vehicle).toMatchObject({ customerName: 'Dueña Real' });
    const a = (await as('recepA').post(`/booking-requests/${r.id}/confirm`, { startAt: r.startAt, endAt: r.endAt, reason: r.reason }).expect(200)).body;
    expect(a.customerName).toBe('Dueña Real');
    expect(await f.prisma.customer.count({ where: { organizationId: f.orgs.A, name: 'Curioso' } })).toBe(0);
  });

  it('rejecting it is notified by email and the time is free again', async () => {
    await ask(guest(slots[2], { locale: 'ca', plate: '5555CCC' })).expect(201);
    const [r] = (await as('recepA').get('/booking-requests').expect(200)).body;
    expect(r.matchingCustomer).toMatchObject({ name: 'Marta Internet' });
    await as('recepA').post(`/booking-requests/${r.id}/reject`, { note: 'Tanquem per vacances' }).expect(204);
    await as('recepA').post(`/booking-requests/${r.id}/reject`, {}).expect(409);
    const sent = await f.prisma.messageDelivery.findFirstOrThrow({ where: { organizationId: f.orgs.A, type: 'BOOKING_REJECTED' } });
    expect(sent).toMatchObject({ to: 'marta@tests.motorops.test', customerId: null, status: 'PENDING' });
    expect(sent.body).toMatch(/com havies demanat[^]*Tanquem per vacances/);
    expect((await page()).days.flatMap((d) => d.slots)).toContain(slots[2]);
  });

  it('two at once do not get the same time', async () => {
    const both = await Promise.all(['1010AAA', '2020AAA'].map((plate) => ask(guest(slots[3], { plate, email: `${plate}@tests.motorops.test` }))));
    expect(both.map((r) => r.status).sort()).toEqual([201, 409]);
  });

  it('rejects made-up times and bad data, ignores bots and limits by IP', async () => {
    const before = await f.prisma.bookingRequest.count({ where: { organizationId: f.orgs.A } });
    const minute = new Date(Date.parse(slots[4]) + 60_000).toISOString();
    await ask(guest(minute)).expect(409);
    await ask(guest('2020-01-01T09:00:00Z')).expect(409);
    await ask(guest(slots[4], { phone: 'llámame' })).expect(400);
    await ask(guest(slots[4], { website: 'http://spam.test' })).expect(201);
    expect(await f.prisma.bookingRequest.count({ where: { organizationId: f.orgs.A } })).toBe(before);
    const same = '203.0.113.200';
    for (let i = 0; i < 8; i++) await ask(guest(slots[4], { website: 'x' }), same).expect(201);
    await ask(guest(slots[4]), same).expect(429);
    await as('adminA').patch('/booking-settings', { ...settings, enabled: false }).expect(200);
    await ask(guest(slots[4])).expect(404);
  });
});
