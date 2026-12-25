import { describe, expect, it } from 'vitest';
import { bookingDays, bookingSettingsSchema } from '@motorops/shared';

const settings = { slotMinutes: 60, morningFrom: '09:00', morningUntil: '11:30', afternoonFrom: '16:00', afternoonUntil: '17:00', weekDays: 5, noticeHours: 24, maxDays: 4 };
// Thursday 25 March 2027, 09:30 in Madrid; the clocks change on Sunday 28.
const now = new Date('2027-03-25T08:30:00Z');
const at = (iso: string) => new Date(iso);

describe('bookingDays', () => {
  it('respects notice, weekends, split hours and clock changes', () => {
    expect(bookingDays(settings, 'Europe/Madrid', now, ['l1'], [])).toEqual([
      { date: '2027-03-26', slots: ['2027-03-26T09:00:00.000Z', '2027-03-26T15:00:00.000Z'] }, // 09:00 is less than 24 h away
      { date: '2027-03-29', slots: ['2027-03-29T07:00:00.000Z', '2027-03-29T08:00:00.000Z', '2027-03-29T14:00:00.000Z'] },
    ]);
  });

  it('a time is offered while a lift is left: assigned ones take theirs and the rest, any', () => {
    const slot = { startAt: at('2027-03-26T09:30:00Z'), endAt: at('2027-03-26T10:30:00Z') };
    const has = (lifts: string[], busy: { startAt: Date; endAt: Date; liftId: string | null }[]) =>
      bookingDays(settings, 'Europe/Madrid', now, lifts, busy)[0].slots.includes('2027-03-26T09:00:00.000Z');
    expect(has(['l1', 'l2'], [{ ...slot, liftId: 'l1' }])).toBe(true);
    expect(has(['l1', 'l2'], [{ ...slot, liftId: 'l1' }, { ...slot, liftId: null }])).toBe(false);
    expect(has(['l1'], [{ ...slot, liftId: 'viejo' }])).toBe(true);
    // Ends exactly when the next one starts: they do not clash.
    expect(has(['l1'], [{ startAt: at('2027-03-26T10:00:00Z'), endAt: at('2027-03-26T11:00:00Z'), liftId: 'l1' }])).toBe(true);
    expect(bookingDays(settings, 'Europe/Madrid', now, [], [])).toEqual([]);
  });

  it('does not allow reversed hours or half an afternoon', () => {
    const ok = { ...settings, enabled: true, slug: 'mi-taller' };
    expect(bookingSettingsSchema.safeParse(ok).success).toBe(true);
    expect(bookingSettingsSchema.safeParse({ ...ok, afternoonFrom: null, afternoonUntil: '' }).success).toBe(true);
    for (const bad of [{ morningUntil: '08:00' }, { afternoonUntil: null }, { afternoonFrom: '10:00' }, { slug: 'Mi taller' }, { slotMinutes: 5 }]) {
      expect(bookingSettingsSchema.safeParse({ ...ok, ...bad }).success).toBe(false);
    }
  });
});
