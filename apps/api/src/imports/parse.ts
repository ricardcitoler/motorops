/**
 * Number written the Spanish or the English way → the API's decimal: "1.234,50 €" and "1,234.50" → "1234.50".
 * A single point followed by three digits ("1.234") means thousands. null if it is not a number.
 */
export function parseNumber(text: string): string | null {
  const v = text.replace(/(€|eur|km|kms|h|ud|uds)\.?$/i, '').replace(/[\s\u00A0'€]/g, '');
  if (!/^-?\d[\d.,]*$/.test(v)) return null;
  const comma = v.lastIndexOf(',');
  const dot = v.lastIndexOf('.');
  let decimal = comma > dot ? ',' : '.';
  const alone = comma < 0 || dot < 0;
  if (alone && (v.split(decimal).length > 2 || (decimal === '.' && /^-?[1-9]\d{0,2}\.\d{3}$/.test(v)))) decimal = '';
  const [whole, fraction, ...rest] = decimal ? v.split(decimal) : [v];
  if (rest.length || /\D/.test(fraction ?? '')) return null;
  // What is left in the integer part can only be well-placed thousands separators.
  if (!/^-?(\d+|\d{1,3}([.,]\d{3})+)$/.test(whole)) return null;
  const digits = whole.replace(/[.,]/g, '');
  return fraction ? `${digits}.${fraction}` : digits;
}

/** "31/12/2026", "31-12-2026" or "2026-12-31" → "2026-12-31"; null if it is not a date. */
export function parseDay(text: string): string | null {
  const local = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})(?:\s.*)?$/.exec(text);
  const iso = local ? `${local[3]}-${local[2].padStart(2, '0')}-${local[1].padStart(2, '0')}` : text.slice(0, 10);
  const date = new Date(`${iso}T00:00:00Z`);
  return /^\d{4}-\d{2}-\d{2}$/.test(iso) && !Number.isNaN(date.getTime()) && date.toISOString().startsWith(iso) ? iso : null;
}
