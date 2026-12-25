// CSV export for Excel in Spanish: ";" as separator, decimal comma and BOM so that it recognises accents.

/** Text or amount already formatted; empty if there is no data. */
export type CsvCell = string | number | null | undefined;

/** The API's decimal ("1234.50") → "1234,50", without a thousands separator so that Excel reads it as a number. */
export const csvNumber = (value: string | number | null) => (value === null ? null : { number: String(value).replace('.', ',') });

function cell(value: CsvCell | { number: string }) {
  if (value === null || value === undefined) return '';
  if (typeof value === 'object') return value.number;
  let text = String(value);
  // Excel runs a text starting like this as a formula: an apostrophe is put before it. A phone number (+34 600…) is not a formula.
  if (/^[=+\-@\t\r]/.test(text) && !/^[+-]?[\d\s]+$/.test(text)) text = `'${text}`;
  return /[";\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

export const toCsv = (rows: (CsvCell | { number: string })[][]) => `\uFEFF${rows.map((r) => r.map(cell).join(';')).join('\r\n')}\r\n`;

/**
 * Reads a CSV from any program: separator ";", "," or tab (whichever appears most in the first row), quotes with line breaks
 * inside and BOM. It keeps empty rows so that the row number is the one seen in Excel.
 */
export function parseCsv(text: string): string[][] {
  const input = text.replace(/^\uFEFF/, '');
  const first = (/^(?:"(?:[^"]|"")*"|[^"\r\n])*/.exec(input)?.[0] ?? '').replace(/"(?:[^"]|"")*"/g, '');
  const separator = [';', '\t', ','].reduce((a, b) => (first.split(b).length > first.split(a).length ? b : a));
  const rows: string[][] = [];
  let row: string[] = [];
  let value = '';
  let quoted = false;
  const endCell = () => {
    // The apostrophe our own export puts before what looks like a formula.
    row.push(value.replace(/^'(?=[=+\-@])/, '').trim());
    value = '';
  };
  const endRow = () => {
    endCell();
    rows.push(row);
    row = [];
  };
  for (let i = 0; i < input.length; i++) {
    const c = input[i];
    if (quoted) {
      if (c !== '"') value += c;
      else if (input[i + 1] === '"') value += input[++i];
      else quoted = false;
    } else if (c === '"' && !value.trim()) {
      value = '';
      quoted = true;
    } else if (c === separator) endCell();
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && input[i + 1] === '\n') i++;
      endRow();
    } else value += c;
  }
  if (value || row.length) endRow();
  return rows;
}
