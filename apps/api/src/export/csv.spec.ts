import { csvNumber, toCsv } from '@motorops/shared';

it('CSV for Excel: quotes, decimal comma and disabled formulas', () => {
  const csv = toCsv([
    ['Cliente', 'Total'],
    ['Pérez; "Hijos"', csvNumber('-1234.50')],
    ['=HYPERLINK("http://x")', null],
    ['+34 600 111 222', 3],
    ['@SUM(A1)\n-2', csvNumber(null)],
  ]);
  expect(csv).toBe('\uFEFFCliente;Total\r\n"Pérez; ""Hijos""";-1234,50\r\n"\'=HYPERLINK(""http://x"")";\r\n+34 600 111 222;3\r\n"\'@SUM(A1)\n-2";\r\n');
});
