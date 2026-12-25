import { createHash } from 'node:crypto';

/**
 * VeriFactu (RD 1007/2023): fingerprint of the invoice registration record and URL of the tax QR.
 * Sources: AEAT, "Detalle de las especificaciones técnicas para generación de la huella o hash" v0.1.2
 * and "Características del QR" v0.5.0. Records are not sent to the AEAT (see docs/adr/0008-*).
 */
export interface AltaFields {
  IDEmisorFactura: string;
  NumSerieFactura: string;
  /** dd-mm-yyyy */
  FechaExpedicionFactura: string;
  TipoFactura: string;
  CuotaTotal: string;
  ImporteTotal: string;
  /** Fingerprint of the previous record; empty in the first one. */
  Huella: string;
  /** yyyy-mm-ddThh:mm:ss+hh:mm */
  FechaHoraHusoGenRegistro: string;
}

const ALTA_ORDER: (keyof AltaFields)[] = [
  'IDEmisorFactura',
  'NumSerieFactura',
  'FechaExpedicionFactura',
  'TipoFactura',
  'CuotaTotal',
  'ImporteTotal',
  'Huella',
  'FechaHoraHusoGenRegistro',
];

/** SHA-256 in uppercase hexadecimal of `field=value&...` (values without surrounding spaces). */
export function altaHash(fields: AltaFields): string {
  const input = ALTA_ORDER.map((k) => `${k}=${fields[k].trim()}`).join('&');
  return createHash('sha256').update(input, 'utf8').digest('hex').toUpperCase();
}

/** Date as dd-mm-yyyy in the workshop's time zone. */
export function issueDate(at: Date, timeZone: string): string {
  const p = parts(at, timeZone);
  return `${p.day}-${p.month}-${p.year}`;
}

/** Instant with the workshop's offset, e.g. 2024-01-01T19:20:30+01:00. */
export function generatedAt(at: Date, timeZone: string): string {
  const p = parts(at, timeZone);
  const local = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second);
  const offset = Math.round((local - Math.floor(at.getTime() / 1000) * 1000) / 60_000);
  const sign = offset < 0 ? '-' : '+';
  const abs = Math.abs(offset);
  const hh = String(Math.floor(abs / 60)).padStart(2, '0');
  const mm = String(abs % 60).padStart(2, '0');
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:${p.second}${sign}${hh}:${mm}`;
}

function parts(at: Date, timeZone: string) {
  const f = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
  return Object.fromEntries(f.formatToParts(at).map((x) => [x.type, x.value])) as Record<
    'year' | 'month' | 'day' | 'hour' | 'minute' | 'second',
    string
  >;
}

/** QR URL: the AEAT test base unless another one is configured (VERIFACTU_QR_BASE). */
export function qrUrl(base: string, nif: string, numserie: string, fecha: string, importe: string): string {
  const q = new URLSearchParams({ nif, numserie, fecha, importe });
  // URLSearchParams encodes the space as "+"; the AEAT asks for %20.
  return `${base}?${q.toString().replace(/\+/g, '%20')}`;
}

export const QR_BASE_TEST = 'https://prewww2.aeat.es/wlpl/TIKE-CONT/ValidarQR';

/**
 * F1 full invoice, F2 simplified (recipient without tax ID), R4 corrective invoice for "other" causes.
 * ponytail: the reason for the correction is not classified (R1–R3); ask for it when correcting if needed.
 */
export function invoiceType(rectifies: boolean, recipientTaxId: string | null): string {
  if (rectifies) return 'R4';
  return recipientTaxId ? 'F1' : 'F2';
}
