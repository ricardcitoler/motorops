import { createHmac } from 'node:crypto';
import { createTenantFixture } from './fixtures.js';

/** Quote link, WhatsApp, vehicle dates and calendar assignment. See docs/adr/0015. */
describe('Customer service (e2e)', () => {
  let f: Awaited<ReturnType<typeof createTenantFixture>>;
  const cookies: Record<string, string> = {};
  let customer: string;
  let vehicle: string;

  const as = (name: string) => ({
    get: (url: string) => f.http().get(`/api/v1${url}`).set('Cookie', cookies[name]),
    post: (url: string, body: object = {}) => f.http().post(`/api/v1${url}`).set('Cookie', cookies[name]).send(body),
    patch: (url: string, body: object) => f.http().patch(`/api/v1${url}`).set('Cookie', cookies[name]).send(body),
    delete: (url: string) => f.http().delete(`/api/v1${url}`).set('Cookie', cookies[name]),
  });
  const guest = {
    get: (url: string) => f.http().get(`/api/v1/public${url}`),
    post: (url: string, body: object = {}) => f.http().post(`/api/v1/public${url}`).send(body),
  };

  beforeAll(async () => {
    process.env.WHATSAPP_TOKEN = 'test-token';
    process.env.WHATSAPP_APP_SECRET = 'test-secret';
    process.env.WHATSAPP_VERIFY_TOKEN = 'test-verify';
    f = await createTenantFixture({ adminA: [['A', 'ADMIN']], recepA: [['A', 'RECEPTION']], contaA: [['A', 'ACCOUNTING']], mecA: [['A', 'MECHANIC']], adminB: [['B', 'ADMIN']] });
    for (const name of ['adminA', 'recepA', 'contaA', 'mecA', 'adminB']) cookies[name] = await f.login(name);
    customer = (await as('recepA').post('/customers', { name: 'Ana Enlace', email: 'ana@enlace.test', phone: '600000000' }).expect(201)).body.id;
    vehicle = (await as('recepA').post('/vehicles', { customerId: customer, plate: '4444ENL', make: 'Seat', model: 'León' }).expect(201)).body.id;
  });

  afterAll(async () => {
    for (const k of ['WHATSAPP_TOKEN', 'WHATSAPP_APP_SECRET', 'WHATSAPP_VERIFY_TOKEN']) delete process.env[k];
    await f.cleanup();
  });

  /** Work order awaiting approval with a sent quote. */
  async function sentQuote() {
    const wo = (await as('recepA').post('/work-orders', { vehicleId: vehicle, complaint: 'Ruido' }).expect(201)).body.id as string;
    await as('adminA').post(`/work-orders/${wo}/transitions`, { to: 'DIAGNOSIS' }).expect(201);
    await as('adminA').post(`/work-orders/${wo}/tasks`, { description: 'Cambiar pastillas', estimatedMinutes: 60 }).expect(201);
    await as('adminA').post(`/work-orders/${wo}/transitions`, { to: 'PENDING_APPROVAL' }).expect(201);
    return { wo, ...(await send(wo)) };
  }
  async function send(wo: string) {
    const draft = (await as('recepA').post(`/work-orders/${wo}/quotes`).expect(201)).body;
    expect(draft.publicUrl).toBeNull();
    const sent = (await as('recepA').post(`/quotes/${draft.id}/send`).expect(201)).body;
    return { id: draft.id as string, url: sent.publicUrl as string, link: `/quotes/${(sent.publicUrl as string).split('/presupuesto/')[1]}` };
  }

  it('the customer sees their quote without a session and with nothing internal; a made-up or draft link says nothing', async () => {
    const q = await sentQuote();
    const res = await guest.get(q.link).expect(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.body).toMatchObject({ customerName: 'Ana Enlace', plate: '4444ENL', status: 'SENT', canDecide: true, superseded: false, total: '54.45' });
    expect(Object.keys(res.body.lines[0]).sort()).toEqual(['description', 'discountPct', 'net', 'quantity', 'taxRate', 'unitPrice']);
    expect(JSON.stringify(res.body)).not.toContain(f.orgs.A);
    expect(JSON.stringify(res.body)).not.toContain(q.id);
    for (const bad of ['x', 'A'.repeat(43), q.id, `${q.link.slice(8, -1)}`]) await guest.get(`/quotes/${bad}`).expect(404);
    // Only whoever manages quotes sees the link, and it goes in the customer's notification.
    expect((await as('contaA').get(`/quotes/${q.id}`).expect(200)).body.publicUrl).toBeNull();
    const delivery = await f.prisma.messageDelivery.findFirstOrThrow({ where: { organizationId: f.orgs.A, quoteId: q.id } });
    expect(delivery.variables).toMatchObject({ quoteUrl: q.url });
    // The office sees notifications and templates, but does not decide quotes: the link reaches it without the code.
    const token = q.link.slice('/quotes/'.length);
    await f.prisma.messageDelivery.update({ where: { id: delivery.id }, data: { subject: q.url, body: `Aquí: ${q.url}` } });
    const seen = [
      await as('contaA').get('/message-deliveries').expect(200),
      await as('contaA').post('/message-templates/preview', { type: 'QUOTE_SENT', subject: '{{quoteUrl}}', body: '{{quoteUrl}}', customerId: customer }).expect(200),
    ].map((r) => JSON.stringify(r.body));
    for (const text of seen) {
      expect(text).toContain('/presupuesto/…');
      expect(text).not.toContain(token);
    }
  });

  it('accepts from the link only once: it approves the work order and records who, when and that it was the customer', async () => {
    const q = await sentQuote();
    await guest.post(`${q.link}/accept`, { name: ' ' }).expect(400);
    const results = await Promise.all([guest.post(`${q.link}/accept`, { name: 'Ana Enlace' }), guest.post(`${q.link}/accept`, { name: 'Ana Enlace' })]);
    expect(results.map((r) => r.status).sort((a, b) => a - b)).toEqual([200, 409]);
    await guest.post(`${q.link}/reject`).expect(409);
    expect((await guest.get(q.link).expect(200)).body).toMatchObject({ status: 'ACCEPTED', canDecide: false, acceptedByName: 'Ana Enlace' });
    expect((await as('recepA').get(`/quotes/${q.id}`).expect(200)).body).toMatchObject({ status: 'ACCEPTED', acceptedByName: 'Ana Enlace', decidedByName: null });
    const wo = (await as('recepA').get(`/work-orders/${q.wo}`).expect(200)).body;
    expect(wo.status).toBe('APPROVED');
    expect(wo.transitions.at(-1)).toMatchObject({ toStatus: 'APPROVED', actorName: null });
    const audit = await f.prisma.auditEvent.findFirstOrThrow({ where: { organizationId: f.orgs.A, action: 'quote.accept', resourceId: q.id } });
    expect(audit).toMatchObject({ actorUserId: null, after: { acceptedByName: 'Ana Enlace', ip: expect.any(String) } });
    await as('adminA').get('/audit-events').expect(200);
  });

  it('a replaced or expired version, or one from a cancelled work order, is not decided; rejecting stores the reason', async () => {
    const v1 = await sentQuote();
    const v2 = await send(v1.wo);
    expect((await guest.get(v1.link).expect(200)).body).toMatchObject({ superseded: true, canDecide: false });
    await guest.post(`${v1.link}/accept`, { name: 'Ana Enlace' }).expect(409);
    await guest.post(`${v1.link}/reject`).expect(409);
    await f.prisma.quote.update({ where: { id: v2.id }, data: { validUntil: new Date(Date.now() - 1000) } });
    await guest.post(`${v2.link}/accept`, { name: 'Ana Enlace' }).expect(409);
    await guest.post(`${v2.link}/reject`).expect(409);
    await f.prisma.quote.update({ where: { id: v2.id }, data: { validUntil: new Date(Date.now() + 86_400_000) } });
    expect((await guest.post(`${v2.link}/reject`, { note: 'Muy caro' }).expect(200)).body).toMatchObject({ status: 'REJECTED' });
    expect((await as('recepA').get(`/quotes/${v2.id}`).expect(200)).body.decisionNote).toBe('Rechazado por el cliente desde su enlace: Muy caro');

    const cancelled = await sentQuote();
    await as('adminA').post(`/work-orders/${cancelled.wo}/transitions`, { to: 'CANCELLED', reason: 'No viene' }).expect(201);
    expect((await guest.get(cancelled.link).expect(200)).body.canDecide).toBe(false);
    await guest.post(`${cancelled.link}/accept`, { name: 'Ana Enlace' }).expect(409);
  });

  it('the MOT and service dates are stored as dates, can be emptied and do not accept just anything', async () => {
    const saved = (await as('recepA').patch(`/vehicles/${vehicle}`, { itvDueDate: '2027-03-28', nextServiceDate: '2027-01-15' }).expect(200)).body;
    expect(saved).toMatchObject({ itvDueDate: '2027-03-28', nextServiceDate: '2027-01-15' });
    expect((await as('recepA').patch(`/vehicles/${vehicle}`, { nextServiceDate: null }).expect(200)).body).toMatchObject({ itvDueDate: '2027-03-28', nextServiceDate: null });
    await as('recepA').patch(`/vehicles/${vehicle}`, { itvDueDate: '28/03/2027' }).expect(400);
    const preview = (await as('recepA').post('/message-templates/preview', { type: 'ITV_DUE', body: '{{plate}} {{dueDate}}', customerId: customer }).expect(200)).body;
    expect(preview).toMatchObject({ body: '4444ENL 28 de marzo de 2027', sample: false });
  });

  it('a reminder goes out before the date; other notifications do not', async () => {
    const rules = (await as('adminA').get('/notification-rules').expect(200)).body as { id: string; type: string; trigger: string; offsetMinutes: number | null }[];
    const itv = rules.find((r) => r.type === 'ITV_DUE')!;
    expect(itv).toMatchObject({ trigger: 'BEFORE', offsetMinutes: 43_200 });
    await as('adminA').patch(`/notification-rules/${itv.id}`, { offsetMinutes: 20_160 }).expect(200);
    await as('adminA').patch(`/notification-rules/${itv.id}`, { offsetMinutes: null }).expect(422);
    await as('adminA').patch(`/notification-rules/${itv.id}`, { trigger: 'EVENT' }).expect(422);
    await as('adminA').patch(`/notification-rules/${rules.find((r) => r.type === 'VEHICLE_READY')!.id}`, { trigger: 'BEFORE', offsetMinutes: 60 }).expect(422);
  });

  it('claiming an overdue invoice starts disabled, is written in days and editing it does not enable it', async () => {
    const list = async () => (await as('adminA').get('/notification-rules').expect(200)).body as { id: string; type: string; enabled: boolean }[];
    const overdue = (await list()).find((r) => r.type === 'INVOICE_OVERDUE')!;
    expect(overdue).toMatchObject({ trigger: 'AFTER', offsetMinutes: 4320, enabled: false, skipWeekends: true, sendFrom: '09:00' });
    const edited = (await as('adminA').patch(`/notification-rules/${overdue.id}`, { offsetMinutes: '10', offsetUnit: 'DAYS' }).expect(200)).body;
    expect(edited).toMatchObject({ offsetMinutes: 14_400, enabled: false, skipWeekends: true });
    expect((await as('adminA').patch(`/notification-rules/${overdue.id}`, { enabled: true }).expect(200)).body).toMatchObject({ enabled: true, skipWeekends: true });
    await as('adminA').patch(`/notification-rules/${overdue.id}`, { offsetMinutes: 366, offsetUnit: 'DAYS' }).expect(400);
    await as('adminA').patch(`/notification-rules/${overdue.id}`, { trigger: 'BEFORE' }).expect(422);
    const itv = (await list()).find((r) => r.type === 'ITV_DUE')!;
    await as('adminA').patch(`/notification-rules/${itv.id}`, { trigger: 'AFTER' }).expect(422);
    const second = { type: 'INVOICE_OVERDUE', name: 'Segundo aviso', trigger: 'AFTER', offsetMinutes: 15, offsetUnit: 'DAYS', primaryChannel: 'EMAIL', primaryTemplateId: (edited as { primaryTemplateId: string }).primaryTemplateId };
    expect((await as('adminA').post('/notification-rules', second).expect(201)).body.offsetMinutes).toBe(21_600);
    const preview = (await as('adminA').post('/message-templates/preview', { type: 'INVOICE_OVERDUE', body: '{{invoiceNumber}} {{invoicePending}}', customerId: customer }).expect(200)).body;
    expect(preview.body).toMatch(/F\d{4}-\d{5} .*€/);
  });

  it('a workshop with the older templates only gets the missing ones, even if two ask at once', async () => {
    await as('adminB').get('/notification-rules').expect(200);
    const where = { organizationId: f.orgs.B, type: 'SERVICE_DUE' };
    await f.prisma.notificationRule.deleteMany({ where });
    await f.prisma.messageTemplate.deleteMany({ where });
    await Promise.all([as('adminB').get('/notification-rules').expect(200), as('adminB').get('/message-templates').expect(200)]);
    expect(await f.prisma.notificationRule.count({ where })).toBe(1);
    expect(await f.prisma.messageTemplate.count({ where })).toBe(6);
    expect(await f.prisma.notificationRule.count({ where: { organizationId: f.orgs.B } })).toBe(8);
    // One from before a language was added: its templates, without repeating the rule.
    await f.prisma.messageTemplate.deleteMany({ where: { ...where, locale: 'en' } });
    await as('adminB').get('/message-templates').expect(200);
    expect(await f.prisma.messageTemplate.count({ where: { ...where, locale: 'en' } })).toBe(2);
    expect(await f.prisma.notificationRule.count({ where })).toBe(1);
  });

  it("WhatsApp connects with Meta's number, and a number belongs to a single workshop", async () => {
    expect((await as('recepA').get('/notification-channels').expect(200)).body).toEqual({ whatsapp: { configured: true, phoneNumberId: null, connected: false } });
    await as('recepA').patch('/notification-channels/whatsapp', { phoneNumberId: '1234567890' }).expect(403);
    await as('adminA').patch('/notification-channels/whatsapp', { phoneNumberId: '+34 600 000 000' }).expect(400);
    const number = String(Date.now());
    expect((await as('adminA').patch('/notification-channels/whatsapp', { phoneNumberId: number }).expect(200)).body.whatsapp).toMatchObject({ phoneNumberId: number, connected: true });
    await as('adminB').patch('/notification-channels/whatsapp', { phoneNumberId: number }).expect(409);
    expect((await as('adminA').patch('/notification-channels/whatsapp', { phoneNumberId: '' }).expect(200)).body.whatsapp.connected).toBe(false);
  });

  it('WhatsApp webhook: only when signed, and a late status does not overwrite a later one', async () => {
    const hook = '/api/v1/webhooks/whatsapp';
    const verify = (token: string, challenge = '12345') => f.http().get(hook).query({ 'hub.mode': 'subscribe', 'hub.verify_token': token, 'hub.challenge': challenge });
    expect((await verify('test-verify').expect(200)).text).toBe('12345');
    await verify('otro').expect(403);
    await verify('test-verify', '<script>').expect(403);

    const wamid = `wamid.${f.orgs.A}`;
    const d = await f.prisma.messageDelivery.create({ data: { organizationId: f.orgs.A, channel: 'WHATSAPP', type: 'VEHICLE_READY', dedupeKey: wamid, status: 'SENT', providerMessageId: wamid } });
    const post = (status: string, secret = 'test-secret') => {
      const body = JSON.stringify({ entry: [{ changes: [{ value: { statuses: [{ id: wamid, status, timestamp: '1800000000' }] } }] }] });
      return f.http().post(hook).set('Content-Type', 'application/json').set('X-Hub-Signature-256', `sha256=${createHmac('sha256', secret).update(body).digest('hex')}`).send(body);
    };
    const status = async () => (await f.prisma.messageDelivery.findUniqueOrThrow({ where: { id: d.id } })).status;
    await post('read', 'otro').expect(403);
    await f.http().post(hook).send({}).expect(403);
    expect(await status()).toBe('SENT');
    await post('read').expect(200);
    await post('delivered').expect(200);
    await post('failed').expect(200);
    expect(await status()).toBe('READ');
  });

  it('lifts and calendar: no overlaps on the same lift, and nothing from another workshop', async () => {
    const lift = (await as('recepA').post('/lifts', { name: 'Elevador 1' }).expect(201)).body.id;
    await as('recepA').post('/lifts', { name: 'Elevador 1' }).expect(409);
    await as('mecA').get('/lifts').expect(403);
    const foreign = (await as('adminB').post('/lifts', { name: 'Elevador 1' }).expect(201)).body.id;
    const employee = (await as('adminA').post('/employees', { code: 'M1', name: 'Mario Mecánico', hourlyCost: '20' }).expect(201)).body.id;
    // The front desk does not see employee records, but does see whom to give the appointment to.
    await as('recepA').get('/employees').expect(403);
    expect((await as('recepA').get('/agenda-employees?q=mario&active=true').expect(200)).body.items).toEqual([{ id: employee, code: 'M1', name: 'Mario Mecánico' }]);

    const other = (await as('recepA').post('/vehicles', { customerId: customer, plate: '5555ENL', make: 'Seat', model: 'Ibiza' }).expect(201)).body.id;
    const at = (hour: number) => `2027-02-10T${String(hour).padStart(2, '0')}:00:00.000Z`;
    const appointment = { vehicleId: vehicle, startAt: at(9), endAt: at(11), reason: 'Frenos', liftId: lift, employeeId: employee };
    const created = (await as('recepA').post('/appointments', appointment).expect(201)).body;
    expect(created).toMatchObject({ liftName: 'Elevador 1', employeeName: 'Mario Mecánico' });
    const clash = await as('recepA').post('/appointments', { ...appointment, vehicleId: other, startAt: at(10), endAt: at(12) }).expect(409);
    expect(clash.body.message).toBe('Ese elevador ya tiene otra cita en ese horario');
    const next = (await as('recepA').post('/appointments', { ...appointment, vehicleId: other, startAt: at(11), endAt: at(12), employeeId: '' }).expect(201)).body;
    expect(next.employeeId).toBeNull();
    await as('recepA').patch(`/appointments/${next.id}`, { liftId: foreign }).expect(404);
    await as('recepA').delete(`/lifts/${lift}`).expect(409);
    // When cancelled, the lift becomes free at that time.
    await as('recepA').patch(`/appointments/${created.id}`, { status: 'CANCELLED' }).expect(200);
    await as('recepA').patch(`/appointments/${next.id}`, { startAt: at(10) }).expect(200);
    expect((await as('recepA').patch(`/lifts/${lift}`, { active: false }).expect(200)).body.active).toBe(false);
    expect((await as('recepA').get('/lifts?active=true').expect(200)).body.items).toEqual([]);
  });
});
