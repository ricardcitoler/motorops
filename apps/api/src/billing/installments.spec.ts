import { dueInstallments, expectedTotal, type BillingPeriod } from '@motorops/shared';

const contract = (billingPeriod: BillingPeriod, startDate: string, endDate: string | null, billingFrom: string | null = null) => ({ billingPeriod, startDate, endDate, billingFrom });
const starts = (periods: { start: string }[]) => periods.map((p) => p.start);

describe('instalments of a contract', () => {
  it("add up to the contract's expected total", () => {
    const dates = ['2027-01-01', '2027-01-15', '2027-01-31', '2027-02-28', '2028-02-29', '2027-12-31'];
    for (const period of ['ONE_OFF', 'DAY', 'WEEK', 'MONTH'] as const) {
      for (const startDate of dates) {
        for (const length of [0, 5, 6, 7, 27, 28, 30, 31, 58, 89, 90, 200, 364, 366]) {
          const endDate = new Date(Date.parse(startDate) + length * 86_400_000).toISOString().slice(0, 10);
          const units = dueInstallments(contract(period, startDate, endDate), [], '2030-01-01').reduce((n, p) => n + p.units, 0);
          expect(`${period} ${startDate} ${endDate}: ${units}.00`).toBe(`${period} ${startDate} ${endDate}: ${expectedTotal({ amount: '1', billingPeriod: period, startDate, endDate })}`);
        }
      }
    }
  });

  it('month: in advance, and a 31st falls on the last day of short months', () => {
    const c = contract('MONTH', '2027-01-31', null);
    expect(dueInstallments(c, [], '2027-01-30')).toEqual([]);
    expect(dueInstallments(c, [], '2027-03-31')).toEqual([
      { start: '2027-01-31', end: '2027-02-27', units: 1 },
      { start: '2027-02-28', end: '2027-03-30', units: 1 },
      { start: '2027-03-31', end: '2027-04-29', units: 1 },
    ]);
  });

  it('day: at the end of the month with the real days, and extending the contract continues where it stopped', () => {
    expect(dueInstallments(contract('DAY', '2027-01-10', '2027-02-14'), [], '2027-02-08')).toEqual([]);
    const first = { start: '2027-01-10', end: '2027-02-09', units: 31 };
    const last = { start: '2027-02-10', end: '2027-02-14', units: 5 };
    expect(dueInstallments(contract('DAY', '2027-01-10', '2027-02-14'), [], '2027-02-14')).toEqual([first, last]);
    expect(dueInstallments(contract('DAY', '2027-01-10', '2027-02-20'), [first, last], '2027-02-20')).toEqual([{ start: '2027-02-15', end: '2027-02-20', units: 6 }]);
  });

  it('does not repeat what was invoiced nor propose anything before "invoice from"', () => {
    const c = contract('MONTH', '2027-01-01', '2027-06-30', '2027-03-01');
    expect(starts(dueInstallments(c, [{ start: '2027-04-01', end: '2027-04-30' }], '2027-05-20'))).toEqual(['2027-03-01', '2027-05-01']);
    expect(dueInstallments(contract('ONE_OFF', '2027-01-01', null), [{ start: '2027-01-01', end: '2027-01-01' }], '2027-05-20')).toEqual([]);
  });
});
