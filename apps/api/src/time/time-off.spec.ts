import { describe, expect, it } from 'vitest';
import { bookingDays, createAbsenceSchema, createHolidaySchema, eachDay, nationalHolidays, workingDays } from '@motorops/shared';

describe('holidays and closing days', () => {
  it('Good Friday falls where it should', () => {
    const goodFriday = (y: number) => nationalHolidays(y).find((h) => h.name === 'Viernes Santo')!.date;
    expect([2024, 2025, 2026, 2027, 2038].map(goodFriday)).toEqual(['2024-03-29', '2025-04-18', '2026-04-03', '2027-03-26', '2038-04-23']);
  });

  it('counts working days without weekends or public holidays, also across a clock change', () => {
    expect(eachDay('2026-12-31', '2027-01-02')).toEqual(['2026-12-31', '2027-01-01', '2027-01-02']);
    expect(workingDays('2026-12-21', '2026-12-27', new Set(['2026-12-25']))).toBe(4);
    expect(workingDays('2027-03-26', '2027-03-29', new Set())).toBe(2);
    expect(workingDays('2026-12-26', '2026-12-27', new Set())).toBe(0);
  });

  it('a closed day is not offered for online booking', () => {
    const s = { slotMinutes: 60, morningFrom: '09:00', morningUntil: '10:00', afternoonFrom: null, afternoonUntil: null, weekDays: 5, noticeHours: 0, maxDays: 2 };
    const dates = (closed?: Set<string>) => bookingDays(s, 'Europe/Madrid', new Date('2026-12-23T05:00:00Z'), ['l1'], [], closed).map((d) => d.date);
    expect(dates()).toEqual(['2026-12-23', '2026-12-24', '2026-12-25']);
    expect(dates(new Set(['2026-12-25']))).toEqual(['2026-12-23', '2026-12-24']);
  });

  it('does not allow reversed dates or endless closures', () => {
    expect(createHolidaySchema.safeParse({ date: '2027-08-01', until: '', name: 'Verano' }).success).toBe(true);
    expect(createHolidaySchema.safeParse({ date: '2027-08-01', until: '2027-07-01', name: 'Verano' }).success).toBe(false);
    expect(createHolidaySchema.safeParse({ date: '2027-08-01', until: '2028-08-01', name: 'Verano' }).success).toBe(false);
    expect(createAbsenceSchema.safeParse({ kind: 'VACATION', startDate: '2027-08-02', endDate: '2027-08-01' }).success).toBe(false);
  });
});
