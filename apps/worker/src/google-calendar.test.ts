import assert from 'node:assert/strict';
import { test } from 'node:test';
import { decryptSecret, encryptSecret } from '@motorops/db';
import { GoogleClient, hashOf, plan, syncGoogleCalendars, type Desired } from './google-calendar.js';

const now = new Date('2026-12-24T10:00:00Z');
const later = new Date('2026-12-25T10:00:00Z');
const event = (summary: string) => ({ summary, start: { dateTime: later.toISOString() }, end: { dateTime: later.toISOString() } });
const credentials = { clientId: 'id', clientSecret: 'test-secret' };
const ID = '11111111-2222-4333-8444-555555555555';

/** Fake Google: stores the calls and answers according to the table (200 by default). */
function fakeGoogle(status: Record<string, number> = {}, token: object = { access_token: 'at' }) {
  const calls: string[] = [];
  const http = (async (url: string, init: RequestInit = {}) => {
    if (url.endsWith('/token')) return Response.json(token, { status: 'error' in token ? 400 : 200 });
    const call = `${init.method} ${url.split('/').pop()}`;
    calls.push(call);
    const code = status[init.method!] ?? 200;
    return new Response(code === 204 ? null : '{}', { status: code });
  }) as unknown as typeof fetch;
  return { calls, http };
}

test('only writes what is new or changed, deletes what was removed and respects what is past', () => {
  const desired: Desired[] = ['igual', 'cambiado', 'nuevo'].map((id) => ({ sourceId: id, endAt: later, event: event(id) }));
  const result = plan(
    desired,
    [
      { sourceId: 'igual', hash: hashOf(event('igual')), endAt: later },
      { sourceId: 'cambiado', hash: 'otro', endAt: later },
      { sourceId: 'quitado', hash: 'x', endAt: later },
      { sourceId: 'pasado', hash: 'x', endAt: new Date(now.getTime() - 1) },
    ],
    now,
  );
  assert.deepEqual(result.put.map((d) => d.sourceId), ['cambiado', 'nuevo']);
  assert.deepEqual(result.remove, ['quitado']);
  assert.deepEqual(result.forget, ['pasado']);
});

test('an event missing in Google is created with our id, without hyphens', async () => {
  const google = fakeGoogle({ PUT: 404 });
  await new GoogleClient('rt', credentials, google.http).put(ID, event('a'));
  assert.deepEqual(google.calls, ['PUT 11111111222243338444555555555555', 'POST events']);
});

test('the encrypted token is recovered with the same key and not with another', () => {
  const encrypted = encryptSecret('refresh', 'a');
  assert.ok(!encrypted.includes('refresh'));
  assert.equal(decryptSecret(encrypted, 'a'), 'refresh');
  assert.throws(() => decryptSecret(encrypted, 'b'));
});

/** Database with a link and an appointment; records what is written to the link. */
function fakeDb(overrides: Record<string, unknown> = {}) {
  const log: unknown[] = [];
  const link = {
    id: 'l1', organizationId: 'o1', userId: 'u1', refreshToken: encryptSecret('rt', credentials.clientSecret),
    syncAppointments: true, syncEvents: false, syncMaintenance: false, disconnectedAt: null, lastSyncAt: null, lastError: null, items: [],
    user: { active: true, memberships: [{ organizationId: 'o1', role: 'RECEPTION', active: true }] },
    ...overrides,
  };
  const appointment = { id: ID, startAt: now, endAt: later, reason: 'Revisión', description: null, vehicle: { plate: '1111AAA', make: 'Seat', model: 'León' }, customer: { name: 'Ana' }, workOrder: null };
  const db = {
    googleCalendarLink: {
      findMany: async () => [link],
      updateMany: async ({ data }: { data: unknown }) => log.push(data),
      deleteMany: async () => log.push('link borrado'),
    },
    googleCalendarItem: { upsert: async ({ create }: { create: { sourceId: string } }) => log.push(create.sourceId), deleteMany: async () => log.push('item borrado') },
    appointment: { findMany: async () => [appointment] },
  };
  return { log, db: db as unknown as Parameters<typeof syncGoogleCalendars>[0] };
}

test('copies the appointment and records the synchronisation', async () => {
  const { db, log } = fakeDb();
  const google = fakeGoogle();
  await syncGoogleCalendars(db, credentials, google.http, now);
  assert.equal(google.calls.length, 1);
  assert.deepEqual(log, [ID, { lastSyncAt: now, lastError: null }]);
});

test('a deactivated user loses what was copied, the permission and the link', async () => {
  const { db, log } = fakeDb({
    items: [{ sourceId: ID, hash: 'x', endAt: later }],
    user: { active: true, memberships: [{ organizationId: 'o1', role: 'RECEPTION', active: false }] },
  });
  const google = fakeGoogle();
  await syncGoogleCalendars(db, credentials, google.http, now);
  assert.deepEqual(google.calls.map((c) => c.split(' ')[0]), ['DELETE', 'POST']);
  assert.deepEqual(log, ['item borrado', 'link borrado']);
});

test('with the permission expired it asks to link again', async () => {
  const { db, log } = fakeDb();
  await syncGoogleCalendars(db, credentials, fakeGoogle({}, { error: 'invalid_grant' }).http, now);
  assert.deepEqual(log, [{ lastError: 'REAUTH' }]);
});
