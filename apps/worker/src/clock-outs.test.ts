import assert from 'node:assert/strict';
import { test } from 'node:test';
import { clockOutDue, noticeMissingClockOuts } from './clock-outs.js';

const at = (time: string) => new Date(`2027-03-01T${time}:00Z`);
const shift = (from: string, to: string) => ({ startAt: at(from), endAt: at(to) });

test('clocking out is awaited until an hour after the shift, or ten hours without one', () => {
  assert.deepEqual(clockOutDue(at('08:05'), [shift('08:00', '16:00')]), at('17:00'));
  assert.deepEqual(clockOutDue(at('08:05'), [shift('08:00', '13:00'), shift('15:00', '18:00')]), at('19:00')); // split shift
  assert.deepEqual(clockOutDue(at('08:05'), []), at('18:05'));
  assert.deepEqual(clockOutDue(at('08:05'), [shift('05:00', '07:00')]), at('18:05')); // a shift already finished does not count
});

/** A fake database with a clock-in open since 8:05 and a shift until 16:00. */
function fake(muted: string[] = []) {
  const rows: { membershipId: string; kind: string; dedupeKey: string; data: { tag: string; who: string } }[] = [];
  const db = {
    attendance: {
      findMany: async () => [{ id: 'a1', organizationId: 'o1', clockIn: at('08:05'), employee: { id: 'e1', name: 'Mario', membershipId: 'm1' }, organization: { timezone: 'Europe/Madrid', staffNoticeMutes: muted.map((kind) => ({ kind })) } }],
    },
    shift: { findMany: async () => [shift('08:00', '16:00')] },
    membership: { findMany: async ({ where }: { where: { id?: unknown } }) => (where.id === 'm1' ? [{ id: 'm1' }] : [{ id: 'jefe' }]) },
    staffNotice: {
      createMany: async ({ data }: { data: typeof rows }) => {
        const fresh = data.filter((d) => !rows.some((r) => r.dedupeKey === d.dedupeKey && r.membershipId === d.membershipId));
        rows.push(...fresh);
        return { count: fresh.length };
      },
    },
  };
  return { rows, run: (time: string) => noticeMissingClockOuts(db as never, at(time)) };
}

test('first it tells the person, then whoever corrects, and only once each', async () => {
  const { rows, run } = fake();
  assert.equal(await run('16:59'), 0);
  assert.equal(await run('17:00'), 1);
  assert.equal(await run('18:59'), 0);
  assert.equal(await run('19:00'), 1);
  assert.equal(await run('23:00'), 0);
  assert.deepEqual(rows.map((r) => [r.membershipId, r.kind]), [['m1', 'CLOCK_OUT_MISSING'], ['jefe', 'CLOCK_OUT_MISSING_TEAM']]);
  assert.match(rows[0].data.tag, /^1\/3, 9:05$/);
});

test('a notice turned off is not created, and turning one off does not turn off the other', async () => {
  const own = fake(['CLOCK_OUT_MISSING']);
  assert.equal(await own.run('20:00'), 1);
  assert.equal(own.rows[0].kind, 'CLOCK_OUT_MISSING_TEAM');
  assert.equal(await fake(['CLOCK_OUT_MISSING', 'CLOCK_OUT_MISSING_TEAM']).run('20:00'), 0);
});
