import { documentTotals, lineNet, sumMoney } from '@motorops/shared';

describe('invoicing totals (exact arithmetic)', () => {
  it('net of a line with discount, rounded to cents', () => {
    expect(lineNet('3', '45')).toBe('135.00');
    expect(lineNet('1.5', '10.01', '10')).toBe('13.51'); // 13.5135
    expect(lineNet('0.333', '0.05')).toBe('0.02'); // 0.01665 → half up
    expect(lineNet('1', '0.10', '15')).toBe('0.09'); // 0.085
    expect(lineNet('-2', '12.50')).toBe('-25.00');
    expect(lineNet('-1', '0.10', '15')).toBe('-0.09'); // symmetrical on credit notes
  });

  it('spec example: 3 h × €45 + €140 of parts, 21 % VAT', () => {
    const totals = documentTotals([
      { net: lineNet('3', '45'), taxRate: '21' },
      { net: '140.00', taxRate: '21' },
    ]);
    expect(totals).toEqual({ subtotal: '275.00', taxTotal: '57.75', total: '332.75', taxes: [{ rate: '21.00', base: '275.00', tax: '57.75' }] });
  });

  it('tax amount per VAT rate on the accumulated base, not per line', () => {
    // Per line it would be 0.02 × 3 = 0.06; on the tax base 0.30 × 21 % = 0.063 → 0.06. With 0.10 × 3 at 10 %: 0.03.
    const totals = documentTotals([
      { net: '0.10', taxRate: '21' },
      { net: '0.10', taxRate: '21' },
      { net: '0.10', taxRate: '21' },
      { net: '0.10', taxRate: '10' },
      { net: '0.10', taxRate: '0' },
    ]);
    expect(totals.taxes).toEqual([
      { rate: '0.00', base: '0.10', tax: '0.00' },
      { rate: '10.00', base: '0.10', tax: '0.01' },
      { rate: '21.00', base: '0.30', tax: '0.06' },
    ]);
    expect(totals.total).toBe('0.57');
  });

  it('0.1 + 0.2 adds up to exactly 0.30', () => {
    expect(sumMoney(['0.10', '0.20'])).toBe('0.30');
    expect(sumMoney(['100.00', '-33.33', '-66.67'])).toBe('0.00');
  });
});
