import { randomUUID } from 'node:crypto';
import { createTenantFixture } from './fixtures.js';

describe('Customer notifications (e2e)', () => {
  let f: Awaited<ReturnType<typeof createTenantFixture>>;
  const cookies: Record<string, string> = {};
  let customer: string;
  let vehicle: string;

  const as = (name: string) => ({
    get: (url: string) => f.http().get(`/api/v1${url}`).set('Cookie', cookies[name]),
    post: (url: string, body: object = {}) => f.http().post(`/api/v1${url}`).set('Cookie', cookies[name]).send(body),
    patch: (url: string, body: object) => f.http().patch(`/api/v1${url}`).set('Cookie', cookies[name]).send(body),
    put: (url: string, body: object) => f.http().put(`/api/v1${url}`).set('Cookie', cookies[name]).send(body),
    delete: (url: string) => f.http().delete(`/api/v1${url}`).set('Cookie', cookies[name]),
  });
  const deliveries = async (type: string) =>
    (await as('adminA').get(`/message-deliveries?customerId=${customer}&type=${type}`).expect(200)).body.items as { id: string; status: string; type: string }[];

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
    customer = (await as('recepA').post('/customers', { name: 'Ana Avisos', email: 'ana@avisos.test', locale: 'ca' }).expect(201)).body.id;
    vehicle = (await as('recepA').post('/vehicles', { customerId: customer, plate: '7777AVI', make: 'Seat', model: 'Ibiza' }).expect(201)).body.id;
  });

  afterAll(() => f.cleanup());

  it("each workshop receives its default rules and templates only once, without seeing another's", async () => {
    const [a1, a2] = await Promise.all([as('adminA').get('/notification-rules'), as('recepA').get('/notification-rules')]);
    expect(a1.status).toBe(200);
    expect(a2.body).toHaveLength(8);
    expect(a1.body.map((r: { type: string }) => r.type).sort()).toEqual(['APPOINTMENT_CONFIRMED', 'APPOINTMENT_REMINDER', 'INVOICE_ISSUED', 'INVOICE_OVERDUE', 'ITV_DUE', 'QUOTE_SENT', 'SERVICE_DUE', 'VEHICLE_READY']);
    // Appointments, reminders and vehicle ready go by WhatsApp with email as fallback; invoice and quote, by email.
    const byType = Object.fromEntries(a1.body.map((r: { type: string; primaryChannel: string; fallbackChannel: string | null }) => [r.type, [r.primaryChannel, r.fallbackChannel]]));
    expect(byType).toEqual({ APPOINTMENT_REMINDER: ['WHATSAPP', 'EMAIL'], ITV_DUE: ['WHATSAPP', 'EMAIL'], SERVICE_DUE: ['WHATSAPP', 'EMAIL'], APPOINTMENT_CONFIRMED: ['WHATSAPP', 'EMAIL'], VEHICLE_READY: ['WHATSAPP', 'EMAIL'], INVOICE_ISSUED: ['EMAIL', null], INVOICE_OVERDUE: ['EMAIL', null], QUOTE_SENT: ['EMAIL', null] });
    const templates = (await as('adminA').get('/message-templates').expect(200)).body;
    expect(templates).toHaveLength(39);
    expect(templates.filter((t: { channel: string }) => t.channel === 'WHATSAPP')).toHaveLength(15);
    const b = (await as('adminB').get('/message-templates').expect(200)).body;
    expect(b.some((t: { id: string }) => templates.some((x: { id: string }) => x.id === t.id))).toBe(false);
    await as('mecA').get('/notification-rules').expect(403);
  });

  it('templates: unknown variables rejected; editing raises the version and is audited', async () => {
    const templates = (await as('adminA').get('/message-templates?type=VEHICLE_READY').expect(200)).body;
    const es = templates.find((t: { locale: string }) => t.locale === 'es');
    await as('recepA').patch(`/message-templates/${es.id}`, { body: 'Hola {{customerName}}' }).expect(403);
    const bad = await as('adminA').patch(`/message-templates/${es.id}`, { body: 'Total: {{invoiceTotal}} {{nope}}' }).expect(422);
    expect(bad.body.message).toContain('{{nope}}');
    const edited = (await as('adminA').patch(`/message-templates/${es.id}`, { body: 'Hola, {{customerName}}: tu {{plate}} está listo.' }).expect(200)).body;
    expect(edited).toMatchObject({ version: 2, body: 'Hola, {{customerName}}: tu {{plate}} está listo.' });
    const audit = await f.prisma.auditEvent.findFirst({ where: { organizationId: f.orgs.A, action: 'template.update', resourceId: es.id } });
    expect(audit?.before).toMatchObject({ version: 1 });
    await as('adminA').delete(`/message-templates/${es.id}`).expect(409);
    await as('adminA').post('/message-templates', { type: 'QUOTE_SENT', channel: 'EMAIL', locale: 'es', name: 'Sin asunto', body: 'x' }).expect(400);
    const extra = (await as('adminA').post('/message-templates', { type: 'QUOTE_SENT', channel: 'EMAIL', locale: 'es', name: 'Breve', subject: 'Presupuesto {{workOrderCode}}', body: '{{quoteTotal}}' }).expect(201)).body;
    await as('adminA').delete(`/message-templates/${extra.id}`).expect(204);
  });

  it('the default WhatsApp templates can also be edited, with their 1,024-character limit', async () => {
    const [wa] = (await as('adminA').get('/message-templates?type=APPOINTMENT_CONFIRMED&channel=WHATSAPP').expect(200)).body;
    expect(wa).toMatchObject({ isDefault: true, version: 1, subject: null });
    await as('adminA').patch(`/message-templates/${wa.id}`, { body: 'x'.repeat(1025) }).expect(422);
    const edited = (await as('adminA').patch(`/message-templates/${wa.id}`, { name: wa.name, body: 'Cita el {{appointmentDate}}, {{customerName}}' }).expect(200)).body;
    expect(edited).toMatchObject({ version: 2, isDefault: true, body: 'Cita el {{appointmentDate}}, {{customerName}}' });
    await as('adminA').post('/message-templates', { type: 'VEHICLE_READY', channel: 'WHATSAPP', locale: 'es', name: 'Largo', body: 'x'.repeat(1025) }).expect(400);
  });

  it('preview with a real customer and escaping in the HTML', async () => {
    const preview = (await as('recepA').post('/message-templates/preview', { type: 'VEHICLE_READY', subject: 'Listo {{plate}}', body: '<b>{{customerName}}</b> {{vehicle}}', customerId: customer }).expect(200)).body;
    expect(preview).toMatchObject({ subject: 'Listo 7777AVI', body: '<b>Ana Avisos</b> Seat Ibiza', sample: true });
    expect(preview.html).toBe('&lt;b&gt;Ana Avisos&lt;/b&gt; Seat Ibiza');
    await as('adminB').post('/message-templates/preview', { type: 'VEHICLE_READY', body: 'x', customerId: customer }).expect(404);
  });

  it("creating an appointment leaves its confirmation in the outbox, with variables in the customer's language", async () => {
    const appointment = (await as('recepA').post('/appointments', { vehicleId: vehicle, startAt: '2027-03-10T09:00:00Z', endAt: '2027-03-10T10:00:00Z', reason: 'Revisió' }).expect(201)).body.id;
    const [d] = await deliveries('APPOINTMENT_CONFIRMED');
    expect(d).toMatchObject({ status: 'PENDING', type: 'APPOINTMENT_CONFIRMED' });
    const row = await f.prisma.messageDelivery.findUniqueOrThrow({ where: { id: d.id } });
    expect(row).toMatchObject({ appointmentId: appointment, vehicleId: vehicle, channel: 'WHATSAPP', dedupeKey: `APPOINTMENT_CONFIRMED:${appointment}:${row.ruleId}` });
    expect(row.variables).toMatchObject({ plate: '7777AVI', appointmentTime: '10:00', appointmentDate: '10 de març del 2027' });
    // The preview now uses the real appointment.
    expect((await as('recepA').post('/message-templates/preview', { type: 'APPOINTMENT_CONFIRMED', body: '{{appointmentReason}}', customerId: customer }).expect(200)).body).toMatchObject({ body: 'Revisió', sample: false });
  });

  it('a sent quote and a completed work order also notify; an OFFSET rule is scheduled', async () => {
    const rules = (await as('adminA').get('/notification-rules').expect(200)).body;
    const ready = rules.find((r: { type: string }) => r.type === 'VEHICLE_READY');
    await as('adminA').post('/notification-rules', { ...ready, id: undefined, primaryTemplateName: undefined, fallbackTemplateName: undefined, name: 'Recordatorio de recogida', trigger: 'OFFSET' }).expect(400);
    await as('adminA').post('/notification-rules', { type: 'VEHICLE_READY', name: 'Recordatorio de recogida', trigger: 'OFFSET', offsetMinutes: 1440, primaryChannel: ready.primaryChannel, primaryTemplateId: ready.primaryTemplateId, sendFrom: '09:00', sendUntil: '20:00', skipWeekends: true }).expect(201);

    const wo = (await as('recepA').post('/work-orders', { vehicleId: vehicle, complaint: 'Avisos' }).expect(201)).body.id;
    await as('jefeA').post(`/work-orders/${wo}/tasks`, { description: 'Revisión', estimatedMinutes: 30 }).expect(201);
    const quote = (await as('recepA').post(`/work-orders/${wo}/quotes`).expect(201)).body.id;
    await as('recepA').post(`/quotes/${quote}/send`).expect(201);
    expect(await deliveries('QUOTE_SENT')).toHaveLength(1);

    await f.prisma.workTask.updateMany({ where: { workOrderId: wo }, data: { status: 'DONE' } });
    await f.prisma.workOrder.update({ where: { id: wo }, data: { status: 'QUALITY_CHECK' } });
    await as('jefeA').post(`/work-orders/${wo}/transitions`, { to: 'COMPLETED' }).expect(201);
    const ready2 = await deliveries('VEHICLE_READY');
    expect(ready2.map((d) => d.status).sort()).toEqual(['PENDING', 'SCHEDULED']);
  });

  it('consents and exceptions per customer, audited and only for whoever may', async () => {
    const before = (await as('recepA').get(`/customers/${customer}/communications`).expect(200)).body;
    expect(before.locale).toBe('ca');
    const consent = (c: { channel: string; category: string }) => c.channel === 'EMAIL' && c.category === 'QUOTES';
    expect(before.consents.find(consent)).toMatchObject({ allowed: true, stored: false });
    expect(before.consents.find((c: { channel: string; category: string }) => c.channel === 'EMAIL' && c.category === 'PROMOTIONS')).toMatchObject({ allowed: false });

    await as('jefeA').put(`/customers/${customer}/consents`, { channel: 'EMAIL', category: 'QUOTES', allowed: false }).expect(403);
    const after = (await as('recepA').put(`/customers/${customer}/consents`, { channel: 'EMAIL', category: 'QUOTES', allowed: false }).expect(200)).body;
    expect(after.consents.find(consent)).toMatchObject({ allowed: false, stored: true, source: 'DESK', recordedByName: 'recepA' });
    expect(await f.prisma.auditEvent.count({ where: { organizationId: f.orgs.A, action: 'consent.update', resourceId: customer } })).toBe(1);

    const rule = before.rules[0].ruleId;
    const off = (await as('recepA').put(`/customers/${customer}/rule-overrides/${rule}`, { enabled: false }).expect(200)).body;
    expect(off.rules.find((r: { ruleId: string }) => r.ruleId === rule).override).toBe(false);
    const cleared = (await as('recepA').put(`/customers/${customer}/rule-overrides/${rule}`, { enabled: null }).expect(200)).body;
    expect(cleared.rules.find((r: { ruleId: string }) => r.ruleId === rule).override).toBeNull();

    await as('adminB').get(`/customers/${customer}/communications`).expect(404);
    await as('adminB').put(`/customers/${customer}/rule-overrides/${rule}`, { enabled: false }).expect(404);
    await as('recepA').patch(`/customers/${customer}`, { preferredChannel: 'WHATSAPP', locale: 'es' }).expect(200);
    expect((await as('recepA').get(`/customers/${customer}/communications`).expect(200)).body).toMatchObject({ preferredChannel: 'WHATSAPP', locale: 'es' });
  });

  it('history: filters, isolation and retry of an unsent notification', async () => {
    const [d] = await deliveries('APPOINTMENT_CONFIRMED');
    await as('recepA').post(`/message-deliveries/${d.id}/retry`).expect(409);
    await f.prisma.messageDelivery.update({ where: { id: d.id }, data: { status: 'SKIPPED', skipReason: 'NO_DESTINATION' } });
    await as('jefeA').post(`/message-deliveries/${d.id}/retry`).expect(403);
    await as('adminB').post(`/message-deliveries/${d.id}/retry`).expect(404);
    await as('recepA').post(`/message-deliveries/${d.id}/retry`).expect(204);
    expect(await f.prisma.messageDelivery.findUniqueOrThrow({ where: { id: d.id } })).toMatchObject({ status: 'PENDING', skipReason: null });
    expect((await as('adminB').get('/message-deliveries').expect(200)).body.total).toBe(0);
    expect((await as('adminA').get('/message-deliveries?status=SCHEDULED').expect(200)).body.total).toBe(1);
    await as('adminA').post(`/message-deliveries/${randomUUID()}/retry`).expect(404);
  });

  it('broadcasts: segment, consent per category, isolation and cancelling', async () => {
    const other = (await as('recepA').post('/customers', { name: 'Beto Sin Email' }).expect(201)).body.id;
    const when = new Date(Date.now() + 3 * 86_400_000).toISOString();
    const service = { category: 'SERVICE', subject: 'Cerramos el {{workshopName}}', body: 'Hola, {{customerName}}: cerramos por vacaciones.', channel: 'EMAIL', scheduledFor: when, segment: 'SELECTED', customerIds: [customer, other] };
    await as('recepA').post('/broadcasts', service).expect(403);
    await as('adminA').post('/broadcasts', { ...service, body: '{{invoiceTotal}}' }).expect(400);
    await as('adminA').post('/broadcasts', { ...service, scheduledFor: '2020-01-01T00:00:00Z' }).expect(422);
    await as('adminB').post('/broadcasts', service).expect(404);

    const b = (await as('adminA').post('/broadcasts', service).expect(201)).body;
    expect(b.counts).toMatchObject({ total: 2, pending: 1, noDestination: 1 });
    const sent = (await as('adminA').get(`/message-deliveries?broadcastId=${b.id}`).expect(200)).body.items;
    expect(sent.map((d: { type: string }) => d.type)).toEqual(['BROADCAST', 'BROADCAST']);

    // Marketing: without an explicit yes nobody receives it.
    const promo = (await as('adminA').post('/broadcasts', { ...service, category: 'PROMOTIONS', segment: 'ALL', customerIds: undefined }).expect(201)).body;
    expect(promo.counts.noConsent).toBe(promo.counts.total);
    await as('adminA').post('/broadcasts', { ...service, segment: 'RECENT' }).expect(400);
    // Their only work order is already completed: nobody has an open work order.
    await as('adminA').post('/broadcasts', { ...service, segment: 'OPEN_WORK_ORDER', customerIds: undefined }).expect(422);

    expect((await as('recepA').get('/broadcasts').expect(200)).body.length).toBe(2);
    expect((await as('adminB').get('/broadcasts').expect(200)).body).toHaveLength(0);
    await as('adminB').post(`/broadcasts/${b.id}/cancel`).expect(404);
    const cancelled = (await as('adminA').post(`/broadcasts/${b.id}/cancel`).expect(200)).body;
    expect(cancelled).toMatchObject({ cancelledAt: expect.any(String), counts: { pending: 0, cancelled: 1, noDestination: 1 } });
    await as('adminA').post(`/broadcasts/${b.id}/cancel`).expect(409);
  });

  it('sending a quote says where it goes; by hand it sends nothing, and it can be sent again without duplicating', async () => {
    const own = (await as('recepA').post('/customers', { name: 'Sin Email' }).expect(201)).body.id;
    const car = (await as('recepA').post('/vehicles', { customerId: own, plate: '7070ENV', make: 'Seat', model: 'Ibiza' }).expect(201)).body.id;
    const wo = (await as('recepA').post('/work-orders', { vehicleId: car, complaint: 'Frenos' }).expect(201)).body.id;
    await as('jefeA').post(`/work-orders/${wo}/tasks`, { description: 'Revisión', estimatedMinutes: 30 }).expect(201);
    const draft = (await as('recepA').post(`/work-orders/${wo}/quotes`).expect(201)).body;
    const sent = () => f.prisma.messageDelivery.findMany({ where: { quoteId: draft.id }, orderBy: { createdAt: 'asc' } });
    expect(draft).toMatchObject({ customerId: own, recipient: { channel: null, to: null, blocked: 'NO_DESTINATION' }, deliveries: [] });
    // Whoever does not manage quotes does not see where it would go.
    expect((await as('contaA').get(`/quotes/${draft.id}`).expect(200)).body.recipient).toBeNull();

    const byHand = (await as('recepA').post(`/quotes/${draft.id}/mark-sent`).expect(201)).body;
    expect(byHand).toMatchObject({ status: 'SENT', deliveries: [] });
    expect(byHand.publicUrl).toContain('/presupuesto/');
    expect(await sent()).toHaveLength(0);
    await as('recepA').post(`/quotes/${draft.id}/mark-sent`).expect(409);
    await as('contaA').post(`/quotes/${draft.id}/send`).expect(403);

    // With the email filled in, it is sent later; while it is in the queue it is not repeated.
    await as('recepA').patch(`/customers/${own}`, { email: 'sin@clientes.test' }).expect(200);
    const queued = (await as('recepA').post(`/quotes/${draft.id}/send`).expect(201)).body;
    expect(queued).toMatchObject({ sentAt: byHand.sentAt, recipient: { channel: 'EMAIL', to: 'sin@clientes.test', blocked: null }, deliveries: [{ status: 'PENDING' }] });
    await as('recepA').post(`/quotes/${draft.id}/send`).expect(409);
    await f.prisma.messageDelivery.updateMany({ where: { quoteId: draft.id }, data: { status: 'SENT' } });
    const both = await Promise.all([1, 2].map(() => as('recepA').post(`/quotes/${draft.id}/send`)));
    expect(both.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(await sent()).toHaveLength(2);

    // Consent rules just as when sending; a decided quote is no longer sent.
    await as('recepA').put(`/customers/${own}/consents`, { channel: 'EMAIL', category: 'QUOTES', allowed: false }).expect(200);
    expect((await as('recepA').get(`/quotes/${draft.id}`).expect(200)).body.recipient.blocked).toBe('NO_CONSENT');
    await as('recepA').post(`/quotes/${draft.id}/accept`, { acceptedByName: 'Cliente', note: 'En el mostrador' }).expect(201);
    expect((await as('recepA').get(`/quotes/${draft.id}`).expect(200)).body.recipient).toBeNull();
    await as('recepA').post(`/quotes/${draft.id}/send`).expect(409);
  });
});
