import { leftOpen, overlapMs, zonedToUtc } from '@motorops/shared';

// Durations = real difference between UTC instants; days are cut in the workshop's time zone.
describe('times: midnight and clock change (Europe/Madrid)', () => {
  const tz = 'Europe/Madrid';
  const day = (d: string) => [zonedToUtc(`${d}T00:00`, tz), zonedToUtc(`${nextDay(d)}T00:00`, tz)] as const;
  const nextDay = (d: string) => new Date(Date.parse(`${d}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
  const h = 3_600_000;

  it('the October clock change day lasts 25 h and the March one 23 h', () => {
    const [octFrom, octTo] = day('2026-10-25');
    const [marFrom, marTo] = day('2026-03-29');
    expect(Date.parse(octTo) - Date.parse(octFrom)).toBe(25 * h);
    expect(Date.parse(marTo) - Date.parse(marFrom)).toBe(23 * h);
  });

  it('a session from 01:30 to 03:30 local time on the October change lasts 3 real hours', () => {
    const start = zonedToUtc('2026-10-25T01:30', tz);
    const end = zonedToUtc('2026-10-25T03:30', tz);
    expect(Date.parse(end) - Date.parse(start)).toBe(3 * h);
    expect(overlapMs(start, end, ...day('2026-10-25'))).toBe(3 * h);
  });

  it('a session from 22:00 to 02:00 splits 2 h into each day', () => {
    const start = zonedToUtc('2026-12-17T22:00', tz);
    const end = zonedToUtc('2026-12-18T02:00', tz);
    expect(overlapMs(start, end, ...day('2026-12-17'))).toBe(2 * h);
    expect(overlapMs(start, end, ...day('2026-12-18'))).toBe(2 * h);
  });

  it('an open session counts up to now', () => {
    const now = new Date('2026-12-17T10:00:00Z');
    expect(overlapMs('2026-12-17T09:00:00Z', null, '2026-12-17T00:00:00Z', '2026-12-18T00:00:00Z', now)).toBe(h);
  });

  it('an open session is left open from the next day in the workshop on, not before', () => {
    const open = { startedAt: '2026-12-17T22:30:00Z', endedAt: null };
    expect(leftOpen(open, tz, new Date('2026-12-17T22:50:00Z'))).toBe(false);
    expect(leftOpen(open, tz, new Date('2026-12-17T23:10:00Z'))).toBe(true);
    expect(leftOpen({ ...open, endedAt: '2026-12-17T22:40:00Z' }, tz, new Date('2026-12-19T10:00:00Z'))).toBe(false);
  });
});
