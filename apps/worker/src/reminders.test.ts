import assert from 'node:assert/strict';
import { test } from 'node:test';
import { overdueRange, reminderKey, reminderRange } from '@motorops/shared';
import { conditionHolds } from './deliveries.js';
import { planReminders } from './reminders.js';
import { templateParameters, whatsappSender } from './whatsapp.js';

const DAY = 86_400_000;
const now = new Date('2027-03-01T10:00:00Z');

test('each rule covers from its notice to that of the next one', () => {
  const at = (days: number) => new Date(now.getTime() + days * DAY).toISOString();
  const iso = (r: { after: Date; until: Date }) => [r.after.toISOString(), r.until.toISOString()];
  assert.deepEqual(iso(reminderRange(now, 30 * 1440, [30 * 1440, 7 * 1440])), [at(7), at(30)]);
  assert.deepEqual(iso(reminderRange(now, 7 * 1440, [30 * 1440, 7 * 1440])), [at(0), at(7)]);
});

test('schedules once per date, and not an appointment made with less notice', async () => {
  const rows: { dedupeKey: string; customerId: string; variables: Record<string, string> }[] = [];
  const org = { name: 'Taller', email: null, address: null, timezone: 'Europe/Madrid' };
  const rule = (over: object) => ({ id: 'r1', organizationId: 'o1', type: 'APPOINTMENT_REMINDER', enabled: true, offsetMinutes: 1440, primaryChannel: 'WHATSAPP', primaryTemplateId: 't1', organization: org, overrides: [], ...over });
  const startAt = new Date(now.getTime() + DAY / 2);
  const appointment = (id: string, createdAt: Date) => ({ id, customerId: `c-${id}`, vehicleId: 'v1', startAt, createdAt, reason: 'Frenos', customer: { name: 'Ana', locale: 'es' }, vehicle: { plate: '1234ABC', make: 'Seat', model: 'León' } });
  const vehicleQueries: { where: { customerId: unknown } }[] = [];
  const db = {
    notificationRule: {
      findMany: async () => [
        rule({}),
        rule({ id: 'r2', type: 'ITV_DUE', enabled: false, offsetMinutes: 43_200, overrides: [{ customerId: 'c9' }] }),
        rule({ id: 'r3', type: 'SERVICE_DUE', enabled: false }),
      ],
    },
    appointment: { findMany: async () => [appointment('a1', new Date(now.getTime() - 3 * DAY)), appointment('a2', now)] },
    vehicle: {
      findMany: async (q: (typeof vehicleQueries)[number]) => {
        vehicleQueries.push(q);
        return [{ id: 'v9', customerId: 'c9', plate: '9', make: 'x', model: 'y', itvDueDate: new Date('2027-03-20T00:00:00Z'), customer: { name: 'Pau', locale: 'ca' } }];
      },
    },
    messageDelivery: {
      createMany: async ({ data }: { data: typeof rows }) => {
        const fresh = data.filter((d) => !rows.some((r) => r.dedupeKey === d.dedupeKey));
        rows.push(...fresh);
        return { count: fresh.length };
      },
    },
  } as unknown as Parameters<typeof planReminders>[0];
  assert.equal(await planReminders(db, now), 2);
  assert.equal(await planReminders(db, now), 0);
  assert.deepEqual(rows.map((r) => r.customerId), ['c-a1', 'c9']);
  assert.equal(rows[1].variables.dueDate, '20 de març del 2027');
  // A disabled rule only looks at whoever has it enabled; one nobody enables is not even queried.
  assert.equal(vehicleQueries.length, 2); // one per pass
  assert.deepEqual(vehicleQueries[0].where.customerId, { in: ['c9'] });
});

test('the reminder is no longer valid if the appointment moves or is cancelled, or if the MOT changes date or owner', () => {
  const startAt = new Date('2027-03-02T09:00:00Z');
  const base = { type: 'APPOINTMENT_REMINDER', ruleId: 'r1', customerId: 'c1', dedupeKey: reminderKey('APPOINTMENT_REMINDER', 'a1', startAt, 'r1'), invoice: null, quote: null, workOrder: null, vehicle: null };
  const appointment = { id: 'a1', status: 'SCHEDULED', startAt };
  assert.equal(conditionHolds({ ...base, appointment }, now), true);
  assert.equal(conditionHolds({ ...base, appointment: { ...appointment, status: 'CANCELLED' } }, now), false);
  assert.equal(conditionHolds({ ...base, appointment: { ...appointment, startAt: new Date('2027-03-03T09:00:00Z') } }, now), false);
  const itvDueDate = new Date('2027-03-01T00:00:00Z');
  const itv = { ...base, type: 'ITV_DUE', appointment: null, dedupeKey: reminderKey('ITV_DUE', 'v1', itvDueDate, 'r1') };
  const vehicle = { id: 'v1', customerId: 'c1', itvDueDate, nextServiceDate: null };
  assert.equal(conditionHolds({ ...itv, vehicle }, now), true); // due today
  assert.equal(conditionHolds({ ...itv, vehicle }, new Date('2027-03-02T10:00:00Z')), false);
  assert.equal(conditionHolds({ ...itv, vehicle: { ...vehicle, customerId: 'c2' } }, now), false);
  assert.equal(conditionHolds({ ...itv, vehicle: { ...vehicle, itvDueDate: null } }, now), false);
});

test('overdue invoice: each term once, only what is pending and without rescuing old ones', async () => {
  const ago = (days: number) => new Date(now.getTime() - days * DAY);
  const iso = (r: { after: Date; until: Date }) => [r.after.toISOString(), r.until.toISOString()];
  assert.deepEqual(iso(overdueRange(now, 3 * 1440, [3 * 1440, 8 * 1440])), [ago(8).toISOString(), ago(3).toISOString()]);
  assert.deepEqual(iso(overdueRange(now, 15 * 1440, [3 * 1440, 15 * 1440])), [ago(22).toISOString(), ago(15).toISOString()]);

  const money = (n: number) => ({ toFixed: (d: number) => n.toFixed(d) });
  const invoice = (id: string, paid: number) => ({ id, customerId: 'c1', workOrderId: null, workOrder: null, series: 'F2027', number: 7, dueDate: ago(4), total: money(121), payments: paid ? [{ amount: money(paid) }] : [], customer: { name: 'Ana', locale: 'es' } });
  let created: { invoiceId: string; dedupeKey: string; variables: Record<string, string> }[] = [];
  const org = { name: 'Taller', email: null, address: null, timezone: 'Europe/Madrid', currency: 'EUR' };
  const db = {
    notificationRule: { findMany: async () => [{ id: 'r1', organizationId: 'o1', type: 'INVOICE_OVERDUE', trigger: 'AFTER', enabled: true, offsetMinutes: 3 * 1440, primaryChannel: 'EMAIL', primaryTemplateId: 't1', organization: org, overrides: [] }] },
    invoice: { findMany: async () => [invoice('i1', 0), invoice('i2', 21), invoice('i3', 121)] },
    messageDelivery: { createMany: async ({ data }: { data: typeof created }) => ((created = data), { count: data.length }) },
  } as unknown as Parameters<typeof planReminders>[0];
  assert.equal(await planReminders(db, now), 2); // not the paid one
  assert.deepEqual(created.map((d) => d.variables.invoicePending.replace(/\s/g, ' ')), ['121,00 €', '100,00 €']);

  const base = { type: 'INVOICE_OVERDUE', ruleId: 'r1', customerId: 'c1', dedupeKey: created[0].dedupeKey, quote: null, workOrder: null, appointment: null, vehicle: null };
  const row = (paid: number, rectifications: { id: string }[] = []) => ({ ...base, invoice: { ...invoice('i1', paid), status: 'ISSUED', rectifications } });
  assert.equal(conditionHolds(row(20), now), true);
  assert.equal(conditionHolds(row(121), now), false); // they paid it while it waited for the time slot
  assert.equal(conditionHolds(row(0, [{ id: 'r' }]), now), false);
});

test("WhatsApp: request to Meta with named parameters, and Meta's error in view", async () => {
  const parameters = templateParameters('Hola, {{customerName}}: {{appointmentReason}} {{customerName}} {{plate}}', { customerName: 'Ana\n  Gil', appointmentReason: 'ITV', plate: '' });
  assert.deepEqual(parameters, [
    { type: 'text', parameter_name: 'customer_name', text: 'Ana Gil' },
    { type: 'text', parameter_name: 'appointment_reason', text: 'ITV' },
    { type: 'text', parameter_name: 'plate', text: '-' },
  ]);
  const calls: { url: string; init: RequestInit }[] = [];
  const reply = (status: number, body: object) => (async (url: string, init: RequestInit) => (calls.push({ url, init }), new Response(JSON.stringify(body), { status }))) as unknown as typeof fetch;
  const message = { to: '+34600000000', subject: null, text: '', html: '', replyTo: null, attachments: [], whatsapp: { phoneNumberId: '123456', templateName: 'cita', locale: 'es', parameters } };
  assert.deepEqual(await whatsappSender('test-token', reply(200, { messages: [{ id: 'wamid.1' }] })).send(message), { messageId: 'wamid.1' });
  assert.match(calls[0].url, /\/123456\/messages$/);
  assert.equal(JSON.parse(String(calls[0].init.body)).template.components[0].parameters.length, 3);
  await assert.rejects(whatsappSender('test-token', reply(400, { error: { code: 132001, message: 'Template does not exist' } })).send(message), /WhatsApp 132001: Template does not exist/);
});
