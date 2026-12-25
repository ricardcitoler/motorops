import { readFileSync } from 'node:fs';
import { guessMapping, IMPORT_KINDS, importFields, parseCsv, toCsv } from '@motorops/shared';
import { parseDay, parseNumber } from './parse.js';

it('numbers written the Spanish and the English way', () => {
  const cases: [string, string | null][] = [
    ['1.234,50 €', '1234.50'], ['1,234.50', '1234.50'], ['12.50', '12.50'], ['12,5', '12.5'], ['1.234', '1234'], ['0.125', '0.125'], ['1.234.567', '1234567'],
    ['123.456 km', '123456'], ['7', '7'], ['-3', '-3'], ['0,0345', '0.0345'], ['12,34,5', null], ['1.23,4.5', null], ['abc', null], ['', null], ['12.34.5', null],
  ];
  for (const [text, expected] of cases) expect([text, parseNumber(text)]).toEqual([text, expected]);
});

it('dates', () => {
  expect(['31/12/2026', '1-2-2026', '2026-12-31', '31/12/2026 00:00', '31/02/2026', '12/2026', ''].map(parseDay)).toEqual(['2026-12-31', '2026-02-01', '2026-12-31', '2026-12-31', null, null, null]);
});

it('reads CSV with any separator, quotes, line breaks inside and empty rows', () => {
  expect(parseCsv('\uFEFFNombre;NIF\r\n"Pérez; ""Hijos""\nS.L.";B1\r\n\r\nAna;')).toEqual([['Nombre', 'NIF'], ['Pérez; "Hijos"\nS.L.', 'B1'], [''], ['Ana', '']]);
  expect(parseCsv('a,"b;c;d"\n1,2')).toEqual([['a', 'b;c;d'], ['1', '2']]);
  expect(parseCsv('a\tb\n1\t2\n')).toEqual([['a', 'b'], ['1', '2']]);
  // What we export can be imported back.
  expect(parseCsv(toCsv([['=x', '+34 600', 'a"b']]))).toEqual([['=x', '+34 600', 'a"b']]);
});

it('proposes the columns by their header', () => {
  expect(guessMapping('customers', ['Código', 'Razón social', 'C.I.F.', 'Teléfono', 'C.P.'])).toEqual({ name: 1, taxId: 2, phone: 3, postalCode: 4 });
  expect(guessMapping('machines', ['Nº de serie', 'Marca', 'Modelo'])).toEqual({ vin: 0, make: 1, model: 2 });
});

it("recognises the template's headers in every language", () => {
  for (const locale of ['es', 'ca']) {
    const { fields } = (JSON.parse(readFileSync(`../web/messages/${locale}.json`, 'utf8')) as { import: { fields: Record<string, string> } }).import;
    for (const kind of IMPORT_KINDS) {
      const names = importFields(kind).map((f) => f.name);
      const headers = names.map((n) => (kind === 'machines' && fields[`${n}Machine`]) || fields[n]);
      expect([locale, kind, guessMapping(kind, headers)]).toEqual([locale, kind, Object.fromEntries(names.map((n, i) => [n, i]))]);
    }
  }
});
