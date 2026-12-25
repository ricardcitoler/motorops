import { createTenantFixture } from './fixtures.js';

/** Manual creation and editing: invoices without a work order, a full work order, draft orders, calendar and Google Calendar. */
describe('Creating and editing by hand (e2e)', () => {
  let f: Awaited<ReturnType<typeof createTenantFixture>>;
  const cookies: Record<string, string> = {};
  let customerId: string;
  let otherCustomerId: string;
  let vehicleId: string;
  let otherVehicleId: string;

  const as = (name: string) => ({
    get: (url: string) => f.http().get(`/api/v1${url}`).set('Cookie', cookies[name]),
    post: (url: string, body: object = {}) => f.http().post(`/api/v1${url}`).set('Cookie', cookies[name]).send(body),
    patch: (url: string, body: object) => f.http().patch(`/api/v1${url}`).set('Cookie', cookies[name]).send(body),
    delete: (url: string) => f.http().delete(`/api/v1${url}`).set('Cookie', cookies[name]),
  });

  beforeAll(async () => {
    f = await createTenantFixture({
      adminA: [['A', 'ADMIN']],
      contaA: [['A', 'ACCOUNTING']],
      recepA: [['A', 'RECEPTION']],
      mecA: [['A', 'MECHANIC']],
      adminB: [['B', 'ADMIN']],
    });
    for (const name of ['adminA', 'contaA', 'recepA', 'mecA', 'adminB']) cookies[name] = await f.login(name);
    // The office also creates and edits customers.
    customerId = (await as('contaA').post('/customers', { name: 'Cliente Uno' }).expect(201)).body.id;
    await as('contaA').patch(`/customers/${customerId}`, { phone: '600000000' }).expect(200);
    otherCustomerId = (await as('adminA').post('/customers', { name: 'Cliente Dos' }).expect(201)).body.id;
    vehicleId = (await as('adminA').post('/vehicles', { customerId, plate: '1111BBB', make: 'Seat', model: 'León' }).expect(201)).body.id;
    otherVehicleId = (await as('adminA').post('/vehicles', { customerId: otherCustomerId, plate: '2222BBB', make: 'Fiat', model: 'Panda' }).expect(201)).body.id;
  });

  afterAll(() => f.cleanup());

  it("the office manages the customer's communications", async () => {
    await as('contaA').get(`/customers/${customerId}/communications`).expect(200);
    const consent = { channel: 'EMAIL', category: 'PROMOTIONS', allowed: true };
    await f.http().put(`/api/v1/customers/${customerId}/consents`).set('Cookie', cookies.contaA).send(consent).expect(200);
    await f.http().put(`/api/v1/customers/${customerId}/consents`).set('Cookie', cookies.mecA).send(consent).expect(403);
  });

  it('invoice without a work order: draft, editable lines, issuing and isolation', async () => {
    await as('mecA').post('/invoices', { customerId }).expect(403);
    await as('adminB').post('/invoices', { customerId }).expect(404);
    let inv = (await as('contaA').post('/invoices', { customerId }).expect(201)).body;
    expect(inv).toMatchObject({ status: 'DRAFT', workOrderId: null, workOrderCode: null, customerName: 'Cliente Uno' });
    await as('contaA').post(`/invoices/${inv.id}/issue`, { sendEmail: false }).expect(409);

    const line = { kind: 'PART', description: 'Aceite 5W30', quantity: '1', unitPrice: '10', discountPct: '0', taxRate: '21' };
    inv = (await as('contaA').post(`/invoices/${inv.id}/lines`, line).expect(201)).body;
    const path = `/invoices/${inv.id}/lines/${inv.lines[0].id}`;
    await as('adminB').patch(path, line).expect(404);
    await as('contaA').patch(path, { ...line, quantity: '-1' }).expect(422);
    inv = (await as('contaA').patch(path, { ...line, quantity: '3' }).expect(200)).body;
    expect(inv.total).toBe('36.30');

    inv = (await as('contaA').post(`/invoices/${inv.id}/issue`, { sendEmail: false }).expect(201)).body;
    expect(inv.status).not.toBe('DRAFT');
    await as('contaA').patch(path, line).expect(409);
    await as('contaA').get(`/invoices/${inv.id}/pdf`).expect(200).expect('content-type', /pdf/);
    await as('contaA').get(`/invoices/${inv.id}/facturae`).expect(200);
  });

  it('work order: reason, kilometres, diagnosis, priority, vehicle and tasks', async () => {
    let wo = (await as('adminA').post('/work-orders', { vehicleId, complaint: 'Ruido' }).expect(201)).body;
    const path = `/work-orders/${wo.id}`;
    wo = (await as('adminA').patch(path, { vehicleId: otherVehicleId, complaint: 'Ruido al frenar', diagnosis: 'Discos', odometerIn: 50_000, priority: 'HIGH' }).expect(200)).body;
    expect(wo).toMatchObject({ vehicleId: otherVehicleId, customerId: otherCustomerId, complaint: 'Ruido al frenar', diagnosis: 'Discos', odometerIn: 50_000, priority: 'HIGH' });
    expect((await as('adminA').get(`/vehicles/${otherVehicleId}`).expect(200)).body.odometer).toBe(50_000);
    await as('adminB').patch(path, { complaint: 'X' }).expect(404);
    await as('mecA').patch(path, { complaint: 'X' }).expect(403);

    const taskId = (await as('adminA').post(`${path}/tasks`, { description: 'Cambiar discos' }).expect(201)).body.tasks[0].id;
    await as('adminB').delete(`${path}/tasks/${taskId}`).expect(404);
    await as('adminA').delete(`${path}/tasks/${taskId}`).expect(204);
    expect((await as('adminA').get(path).expect(200)).body.tasks).toHaveLength(0);

    // With a quote made, the vehicle can no longer be changed.
    await f.prisma.quote.create({ data: { organizationId: f.orgs.A, workOrderId: wo.id, version: 1, createdByUserId: (await f.prisma.user.findUniqueOrThrow({ where: { email: f.email('adminA') } })).id } });
    await as('adminA').patch(path, { vehicleId }).expect(409);
  });

  it('draft order: supplier, delivery and notes change; once sent, they do not', async () => {
    const [a, b] = await Promise.all(['Proveedor A', 'Proveedor B'].map(async (name) => (await as('adminA').post('/suppliers', { name }).expect(201)).body.id));
    const po = (await as('adminA').post('/purchase-orders', { supplierId: a }).expect(201)).body;
    const path = `/purchase-orders/${po.id}`;
    expect((await as('adminA').patch(path, { supplierId: b, notes: 'Urgente' }).expect(200)).body).toMatchObject({ supplierId: b, notes: 'Urgente' });
    await as('adminB').patch(path, { notes: 'X' }).expect(404);
    await f.prisma.purchaseOrder.update({ where: { id: po.id }, data: { status: 'SENT' } });
    await as('adminA').patch(path, { notes: 'Tarde' }).expect(409);
  });

  it('calendar events: creating, duration, editing, deleting and permissions', async () => {
    const input = { title: 'Inventario', startAt: '2026-06-01T08:00:00.000Z', durationMinutes: '90', description: 'Todo el almacén', googleSync: 'false' };
    const e = (await as('recepA').post('/calendar-events', input).expect(201)).body;
    expect(e).toMatchObject({ title: 'Inventario', endAt: '2026-06-01T09:30:00.000Z', durationMinutes: 90, googleSync: false, createdByName: 'recepA' });
    const path = `/calendar-events/${e.id}`;
    // Moving the start keeps the duration.
    expect((await as('recepA').patch(path, { startAt: '2026-06-01T10:00:00.000Z' }).expect(200)).body.endAt).toBe('2026-06-01T11:30:00.000Z');
    expect((await as('recepA').patch(path, { durationMinutes: 30, description: null }).expect(200)).body).toMatchObject({ endAt: '2026-06-01T10:30:00.000Z', description: null });
    const range = '?from=2026-06-01T00:00:00.000Z&to=2026-06-02T00:00:00.000Z';
    expect((await as('recepA').get(`/calendar-events${range}`).expect(200)).body).toHaveLength(1);
    expect((await as('adminB').get(`/calendar-events${range}`).expect(200)).body).toHaveLength(0);
    await as('recepA').post('/calendar-events', { ...input, durationMinutes: 0 }).expect(400);
    await as('adminB').patch(path, { title: 'X' }).expect(404);
    await as('adminB').delete(path).expect(404);
    await as('mecA').post('/calendar-events', input).expect(403);
    await as('recepA').delete(path).expect(204);
  });

  it('appointment: description and whether it is copied to Google', async () => {
    const a = (await as('recepA').post('/appointments', { vehicleId, startAt: '2026-06-03T08:00:00.000Z', endAt: '2026-06-03T09:00:00.000Z', reason: 'Revisión', description: 'Trae la llave' }).expect(201)).body;
    expect(a).toMatchObject({ description: 'Trae la llave', googleSync: true });
    expect((await as('recepA').patch(`/appointments/${a.id}`, { description: null, googleSync: 'false' }).expect(200)).body).toMatchObject({ description: null, googleSync: false });
  });

  describe('Google Calendar', () => {
    beforeEach(() => {
      vi.stubEnv('GOOGLE_CLIENT_ID', 'cliente-de-prueba');
      vi.stubEnv('GOOGLE_CLIENT_SECRET', 'secreto-de-prueba');
    });
    afterEach(() => {
      vi.unstubAllEnvs();
      vi.unstubAllGlobals();
    });

    it('without credentials on the server it is not offered', async () => {
      vi.stubEnv('GOOGLE_CLIENT_ID', '');
      expect((await as('recepA').get('/google-calendar').expect(200)).body).toEqual({ configured: false, link: null });
      await as('recepA').get('/google-calendar/connect').expect(409);
    });

    it("links only with that session's state, stores the token encrypted and adjusts what is copied", async () => {
      const idToken = `x.${Buffer.from(JSON.stringify({ email: 'taller@gmail.test' })).toString('base64url')}.x`;
      const google = vi.fn(async () => Response.json({ refresh_token: 'token-secreto', id_token: idToken, scope: 'openid https://www.googleapis.com/auth/calendar.events' }));
      vi.stubGlobal('fetch', google);
      const url = new URL((await as('recepA').get('/google-calendar/connect').expect(302)).headers.location);
      expect(url.origin).toBe('https://accounts.google.com');
      const state = url.searchParams.get('state')!;
      const callback = (name: string, s: string) => as(name).get(`/google-calendar/callback?${new URLSearchParams({ code: 'c', state: s })}`).expect(302);

      // Someone else's state, or a tampered one, links nothing and does not reach Google.
      expect((await callback('adminA', state)).headers.location).toMatch(/google=error$/);
      expect((await callback('recepA', `${Date.now() + 1e9}.${state.split('.')[1]}`)).headers.location).toMatch(/google=error$/);
      expect(google).not.toHaveBeenCalled();

      expect((await callback('recepA', state)).headers.location).toMatch(/\/agenda\?google=vinculado$/);
      const res = await as('recepA').get('/google-calendar').expect(200);
      expect(res.body.link).toMatchObject({ email: 'taller@gmail.test', syncAppointments: true, error: null });
      expect(JSON.stringify(res.body)).not.toContain('token');
      const row = await f.prisma.googleCalendarLink.findFirstOrThrow({ where: { organizationId: f.orgs.A } });
      expect(row.refreshToken).not.toContain('token-secreto');

      expect((await as('recepA').patch('/google-calendar', { syncAppointments: false }).expect(200)).body.link.syncAppointments).toBe(false);
      await as('adminA').patch('/google-calendar', { syncAppointments: false }).expect(404);
      await as('recepA').delete('/google-calendar').expect(204);
      expect((await as('recepA').get('/google-calendar').expect(200)).body.link).toBeNull();
    });
  });
});
