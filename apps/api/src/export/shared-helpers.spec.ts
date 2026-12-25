import { barcodeVariants, quarterOf } from '@motorops/shared';

it('quarter of a date and the earlier ones, also across years', () => {
  expect(quarterOf('2026-12-31')).toEqual({ year: 2026, quarter: 4, from: '2026-10-01', to: '2027-01-01' });
  expect(quarterOf('2027-01-01', -1)).toEqual(quarterOf('2026-10-01'));
  expect(quarterOf('2026-05-10', -6)).toEqual({ year: 2024, quarter: 4, from: '2024-10-01', to: '2025-01-01' });
});

it('a UPC-A and its EAN-13 with a leading zero are the same code', () => {
  expect(barcodeVariants('036000291452')).toEqual(['036000291452', '0036000291452']);
  expect(barcodeVariants('0036000291452')).toEqual(['0036000291452', '036000291452']);
  expect(barcodeVariants('8412345678905')).toEqual(['8412345678905']);
});
