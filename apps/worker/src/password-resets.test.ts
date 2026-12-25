import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import type { PrismaClient } from '@motorops/db';
import { sendPasswordResets, type ResetMail } from './password-resets.js';

test('stores only the fingerprint of the sent token and, if sending fails, leaves it pending', async () => {
  const row = { id: '1', sentAt: null as Date | null, tokenHash: '', user: { email: 'ana@taller.test', name: 'Ana' } };
  const prisma = {
    passwordReset: {
      deleteMany: async () => ({ count: 0 }),
      findMany: async () => (row.sentAt ? [] : [row]),
      updateMany: async ({ data }: { data: object }) => (Object.assign(row, data), { count: 1 }),
      update: async ({ data }: { data: object }) => Object.assign(row, data),
    },
  } as unknown as PrismaClient;

  await sendPasswordResets(prisma, () => Promise.reject(new Error('no mail server')), 'https://taller.test');
  assert.equal(row.sentAt, null);

  const sent: ResetMail[] = [];
  await sendPasswordResets(prisma, async (m) => sent.push(m), 'https://taller.test');
  const token = /restablecer#(\S+)/.exec(sent[0].text)![1];
  assert.equal(sent[0].to, 'ana@taller.test');
  assert.equal(row.tokenHash, createHash('sha256').update(token).digest('hex'));
  assert.ok(row.sentAt);

  // With an access to be confirmed, the email is that workshop's and does not show the account's name.
  Object.assign(row, { sentAt: null, membership: { organization: { name: 'Taller Sur' } } });
  await sendPasswordResets(prisma, async (m) => sent.push(m), 'https://taller.test');
  assert.match(sent[1].subject, /Taller Sur/);
  assert.match(sent[1].text, /\/restablecer#\S{40}/);
  assert.doesNotMatch(sent[1].text, /Ana/);
});
