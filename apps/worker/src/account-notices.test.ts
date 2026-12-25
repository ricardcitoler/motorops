import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { PrismaClient } from '@motorops/db';
import { sendAccountNotices } from './account-notices.js';
import type { ResetMail } from './password-resets.js';

test("notifies with the workshop's time, deletes what was sent and postpones what fails", async () => {
  const now = new Date('2026-12-25T10:00:00Z');
  const row = { id: '1', kind: 'PASSWORD_CHANGED', createdAt: now, nextAt: now, user: { email: 'ana@taller.test', name: 'Ana', memberships: [{ organization: { timezone: 'Atlantic/Canary' } }] } };
  let rows = [row];
  const prisma = {
    accountNotice: {
      deleteMany: async ({ where }: { where: { id?: string } }) => void (where.id && (rows = [])),
      findMany: async () => rows.filter((r) => r.nextAt <= now),
      updateMany: async ({ data }: { data: object }) => Object.assign(row, data),
    },
  } as unknown as PrismaClient;

  await sendAccountNotices(prisma, () => Promise.reject(new Error('no mail server')), 'https://taller.test', now);
  assert.equal(rows.length, 1);
  assert.ok(row.nextAt > now);

  row.nextAt = now;
  const sent: ResetMail[] = [];
  await sendAccountNotices(prisma, async (m) => sent.push(m), 'https://taller.test', now);
  assert.equal(rows.length, 0);
  assert.equal(sent[0].to, 'ana@taller.test');
  assert.match(sent[0].text, /25 de diciembre de 2026\D+10:00/);
  assert.match(sent[0].text, /https:\/\/taller\.test\/recuperar/);
});
