import assert from 'node:assert/strict';
import { test } from 'node:test';
import { conditionHolds, deliver, MAX_ATTEMPTS, sweep, type ChannelSender, type OutgoingMessage } from './deliveries.js';

const template = {
  id: 't1',
  locale: 'es',
  version: 3,
  subject: 'Factura {{invoiceNumber}}',
  body: 'Hola, {{customerName}}: <total> {{invoiceTotal}}',
};

/** In-memory database with just what deliver() uses. */
function fakeDb(overrides: Record<string, unknown> = {}) {
  const row: Record<string, unknown> & { status: string; attempts: number } = {
    id: 'd1',
    organizationId: 'o1',
    type: 'INVOICE_ISSUED',
    channel: 'EMAIL',
    to: null,
    subject: null,
    body: null,
    status: 'PENDING',
    attempts: 0,
    scheduledFor: new Date(0),
    ruleId: 'r1',
    customerId: 'c1',
    lastError: null,
    providerMessageId: null,
    skipReason: null,
    variables: { customerName: 'Ana <script>', invoiceNumber: 'F2026-00001', invoiceTotal: '12,10 €' },
    attachments: [{ type: 'INVOICE_PDF' }],
    organization: { name: 'Taller', email: 'taller@test', timezone: 'Europe/Madrid' },
    customer: { email: 'ana@test.es', phone: null, preferredChannel: null, locale: 'es' },
    rule: { enabled: true, primaryChannel: 'EMAIL', fallbackChannel: null, primaryTemplate: template, fallbackTemplate: null },
    template,
    invoice: { status: 'ISSUED', pdf: new Uint8Array([37, 80, 68, 70]), series: 'F2026', number: 1 },
    quote: null,
    workOrder: null,
    appointment: null,
    ...overrides,
  };
  const db = {
    messageDelivery: {
      updateMany: async ({ where, data }: { where: { status: { in: string[] } }; data: { status: string } }) => {
        if (!where.status.in.includes(row.status)) return { count: 0 };
        row.status = data.status;
        row.attempts += 1;
        return { count: 1 };
      },
      findUniqueOrThrow: async () => ({ ...row }),
      update: async ({ data }: { data: Record<string, unknown> }) => Object.assign(row, data),
    },
    messageTemplate: { findFirst: async () => null },
    customerRuleOverride: { findUnique: async () => null },
    customerChannelConsent: { findMany: async () => [] },
  };
  return { row, db: db as unknown as Parameters<typeof deliver>[0] };
}

const failing = (times: number): ChannelSender & { sent: OutgoingMessage[] } => {
  let calls = 0;
  const sent: OutgoingMessage[] = [];
  return {
    channel: 'EMAIL',
    sent,
    async send(message) {
      calls += 1;
      if (calls <= times) throw new Error('ECONNREFUSED');
      sent.push(message);
      return { messageId: '<id@mailpit>' };
    },
  };
};

test('a transient failure is retried and ends up sent with the PDF and the template filled in', async () => {
  const { row, db } = fakeDb();
  const sender = failing(2);
  await assert.rejects(deliver(db, [sender], 'd1'));
  await assert.rejects(deliver(db, [sender], 'd1'));
  assert.equal(row.status, 'SENDING');
  assert.equal(row.lastError, 'ECONNREFUSED');
  assert.equal(await deliver(db, [sender], 'd1'), 'sent');
  assert.equal(row.status, 'SENT');
  assert.equal(row.providerMessageId, '<id@mailpit>');
  assert.equal(row.attempts, 3);
  assert.equal(row.to, 'ana@test.es');
  assert.equal(row.templateVersion, 3);
  const [message] = sender.sent;
  assert.equal(message.subject, 'Factura F2026-00001');
  assert.equal(message.text, 'Hola, Ana <script>: <total> 12,10 €');
  assert.equal(message.html, 'Hola, Ana &lt;script&gt;: &lt;total&gt; 12,10 €');
  assert.equal(message.attachments[0].filename, 'F2026-00001.pdf');
});

test('reprocessing a finished delivery does not send another email', async () => {
  const { db } = fakeDb();
  const sender = failing(0);
  await deliver(db, [sender], 'd1');
  assert.equal(await deliver(db, [sender], 'd1'), 'skipped');
  assert.equal(sender.sent.length, 1);
});

test('after the last attempt it stays failed, visible and without more retries', async () => {
  const { row, db } = fakeDb();
  const sender = failing(Infinity);
  for (let i = 1; i < MAX_ATTEMPTS; i++) await assert.rejects(deliver(db, [sender], 'd1'));
  assert.equal(await deliver(db, [sender], 'd1'), 'failed');
  assert.equal(row.status, 'FAILED');
  assert.equal(row.lastError, 'ECONNREFUSED');
  assert.equal(await deliver(db, [sender], 'd1'), 'skipped');
});

test("without the customer's email it is not sent and the reason is kept", async () => {
  const { row, db } = fakeDb({ customer: { email: null, phone: null, preferredChannel: null, locale: 'es' } });
  const sender = failing(0);
  assert.equal(await deliver(db, [sender], 'd1'), 'not-sent:NO_DESTINATION');
  assert.equal(row.status, 'SKIPPED');
  assert.equal(row.skipReason, 'NO_DESTINATION');
  assert.equal(sender.sent.length, 0);
});

test('a disabled rule does not send', async () => {
  const { row, db } = fakeDb({ rule: { enabled: false, primaryChannel: 'EMAIL', fallbackChannel: null, primaryTemplate: template, fallbackTemplate: null } });
  assert.equal(await deliver(db, [failing(0)], 'd1'), 'not-sent:RULE_DISABLED');
  assert.equal(row.skipReason, 'RULE_DISABLED');
});

test('the condition is checked again when sending', () => {
  const now = new Date('2026-12-18T10:00:00Z');
  const base = { invoice: null, quote: null, workOrder: null, appointment: null };
  assert.equal(conditionHolds({ ...base, type: 'QUOTE_SENT', quote: { status: 'ACCEPTED', validUntil: null } }, now), false);
  assert.equal(conditionHolds({ ...base, type: 'QUOTE_SENT', quote: { status: 'SENT', validUntil: new Date('2026-12-17T00:00:00Z') } }, now), false);
  assert.equal(conditionHolds({ ...base, type: 'VEHICLE_READY', workOrder: { status: 'DELIVERED' } }, now), false);
  assert.equal(conditionHolds({ ...base, type: 'APPOINTMENT_CONFIRMED', appointment: { status: 'SCHEDULED', startAt: new Date('2026-12-19T09:00:00Z') } }, now), true);
  assert.equal(conditionHolds({ ...base, type: 'APPOINTMENT_CONFIRMED', appointment: { status: 'CANCELLED', startAt: new Date('2026-12-19T09:00:00Z') } }, now), false);
});

test('outside the slot it is rescheduled to the next one instead of being sent', async () => {
  // Friday 18/12/2026 at 21:30 in Madrid; slot 9-20 h without weekends → Monday 21 at 9:00.
  const now = new Date('2026-12-18T20:30:00Z');
  const rows = [
    { id: 'a', updatedAt: now, rule: { sendFrom: '09:00', sendUntil: '20:00', skipWeekends: true }, organization: { timezone: 'Europe/Madrid' } },
    { id: 'b', updatedAt: now, rule: null, organization: { timezone: 'Europe/Madrid' } },
  ];
  const updates: { id: string; scheduledFor: Date }[] = [];
  const db = {
    messageDelivery: {
      findMany: async () => rows,
      update: async ({ where, data }: { where: { id: string }; data: { scheduledFor: Date } }) => updates.push({ id: where.id, scheduledFor: data.scheduledFor }),
    },
  } as unknown as Parameters<typeof sweep>[0];
  const queued: string[] = [];
  assert.equal(await sweep(db, async (id) => queued.push(id), now), 1);
  assert.deepEqual(queued, ['b']);
  assert.deepEqual(updates, [{ id: 'a', scheduledFor: new Date('2026-12-21T08:00:00Z') }]);
});

test('WhatsApp not connected: it goes out by the fallback email and the history says so', async () => {
  const wa = { ...template, id: 't-wa', subject: null, body: 'WA {{customerName}}' };
  const { row, db } = fakeDb({
    type: 'VEHICLE_READY',
    attachments: null,
    invoice: null,
    workOrder: { status: 'COMPLETED' },
    customer: { email: 'ana@test.es', phone: '600000000', preferredChannel: null, locale: 'es' },
    rule: { enabled: true, primaryChannel: 'WHATSAPP', fallbackChannel: 'EMAIL', primaryTemplate: wa, fallbackTemplate: template },
  });
  const sender = failing(0);
  assert.equal(await deliver(db, [sender], 'd1'), 'sent');
  assert.equal(row.channel, 'EMAIL');
  assert.equal(row.templateId, 't1');
  assert.equal(row.fallbackFrom, 'WHATSAPP');
  assert.equal(row.fallbackReason, 'CHANNEL_UNAVAILABLE');
});

test('WhatsApp not connected and no fallback: it is not sent and the reason is kept', async () => {
  const { row, db } = fakeDb({
    customer: { email: 'ana@test.es', phone: '600000000', preferredChannel: null, locale: 'es' },
    rule: { enabled: true, primaryChannel: 'WHATSAPP', fallbackChannel: null, primaryTemplate: template, fallbackTemplate: null },
  });
  assert.equal(await deliver(db, [failing(0)], 'd1'), 'not-sent:CHANNEL_UNAVAILABLE');
  assert.equal(row.status, 'SKIPPED');
});

test('a broadcast uses its own text and the chosen category', async () => {
  const broadcast = { category: 'PROMOTIONS', channel: 'EMAIL', fallbackChannel: null, subject: 'Ofertas {{workshopName}}', body: 'Hola, {{customerName}}' };
  const promo = fakeDb({ type: 'BROADCAST', ruleId: null, rule: null, template: null, attachments: null, invoice: null, broadcast, variables: { customerName: 'Ana', workshopName: 'Taller' } });
  // Without a stored yes, promotions do not go out.
  assert.equal(await deliver(promo.db, [failing(0)], 'd1'), 'not-sent:NO_CONSENT');

  const service = fakeDb({ type: 'BROADCAST', ruleId: null, rule: null, template: null, attachments: null, invoice: null, broadcast: { ...broadcast, category: 'SERVICE' }, variables: { customerName: 'Ana', workshopName: 'Taller' } });
  const sender = failing(0);
  assert.equal(await deliver(service.db, [sender], 'd1'), 'sent');
  assert.equal(sender.sent[0].subject, 'Ofertas Taller');
  assert.equal(sender.sent[0].text, 'Hola, Ana');
  assert.equal(service.row.templateId, null);
});

test('WhatsApp is only used with the number connected and the template registered in Meta; otherwise it goes by email', async () => {
  const wa = { ...template, id: 'w1', subject: null, body: 'Hola, {{customerName}}', waTemplateName: 'factura' };
  const rule = { enabled: true, primaryChannel: 'WHATSAPP', fallbackChannel: 'EMAIL', primaryTemplate: wa, fallbackTemplate: template };
  const customer = { email: 'ana@test.es', phone: '600000000', preferredChannel: null, locale: 'es' };
  const organization = { name: 'Taller', email: null, timezone: 'Europe/Madrid', whatsappPhoneNumberId: '123456' };
  const run = async (over: Record<string, unknown>) => {
    const { row, db } = fakeDb({ rule, customer, organization, ...over });
    const email = failing(0);
    const whatsapp = { ...failing(0), channel: 'WHATSAPP' as const };
    await deliver(db, [email, whatsapp], 'd1');
    return { row, email, whatsapp };
  };
  const ok = await run({});
  assert.equal(ok.row.channel, 'WHATSAPP');
  assert.equal(ok.whatsapp.sent[0].whatsapp?.templateName, 'factura');
  for (const over of [{ organization: { ...organization, whatsappPhoneNumberId: null } }, { rule: { ...rule, primaryTemplate: { ...wa, waTemplateName: null } } }]) {
    const { row, email } = await run(over);
    assert.equal(email.sent.length, 1);
    assert.equal(row.channel, 'EMAIL');
    assert.equal(row.fallbackReason, 'CHANNEL_UNAVAILABLE');
  }
});

test('a notification already written and without a customer (rejected online booking) goes to its destination, with the text escaped', async () => {
  const sender = failing(0);
  const { db, row } = fakeDb({ type: 'BOOKING_REJECTED', customerId: null, customer: null, ruleId: null, rule: null, template: null, invoice: null, attachments: null, variables: null, to: 'ana@test.es', subject: 'No podemos', body: 'Hola, <a href="//malo">Ana</a>' });
  assert.equal(await deliver(db, [sender], 'd1'), 'sent');
  assert.equal(sender.sent[0].to, 'ana@test.es');
  assert.doesNotMatch(sender.sent[0].html, /<a /);
  assert.equal(row.status, 'SENT');
});

test('a supplier order goes out with its PDF; if cancelled before leaving, it is not sent', async () => {
  const base = { type: 'PURCHASE_ORDER', customerId: null, customer: null, ruleId: null, rule: null, template: null, invoice: null, variables: null, to: 'pedidos@test.es', subject: 'Pedido', body: 'Hola', attachments: [{ type: 'PURCHASE_ORDER_PDF' }] };
  const order = { status: 'SENT', number: 7, pdf: new Uint8Array([37, 80, 68, 70]) };
  const sender = failing(0);
  assert.equal(await deliver(fakeDb({ ...base, purchaseOrder: order }).db, [sender], 'd1'), 'sent');
  assert.equal(sender.sent[0].attachments[0].filename, 'PC-00007.pdf');
  const cancelled = fakeDb({ ...base, purchaseOrder: { ...order, status: 'CANCELLED' } });
  assert.equal(await deliver(cancelled.db, [sender], 'd1'), 'not-sent:CONDITION_CHANGED');
  assert.equal(sender.sent.length, 1);
});

test('a machine offer goes out with its PDF; if already answered before leaving, it is not sent', async () => {
  const base = { type: 'MACHINE_OFFER', customerId: null, customer: null, ruleId: null, rule: null, template: null, invoice: null, variables: null, to: 'cliente@test.es', subject: 'Oferta', body: 'Hola', attachments: [{ type: 'MACHINE_OFFER_PDF' }] };
  const offer = { status: 'SENT', number: 7, pdf: new Uint8Array([37, 80, 68, 70]) };
  const sender = failing(0);
  assert.equal(await deliver(fakeDb({ ...base, machineOffer: offer }).db, [sender], 'd1'), 'sent');
  assert.equal(sender.sent[0].attachments[0].filename, 'OM-00007.pdf');
  assert.equal(await deliver(fakeDb({ ...base, machineOffer: { ...offer, status: 'REJECTED' } }).db, [sender], 'd1'), 'not-sent:CONDITION_CHANGED');
});
