import PDFDocument from 'pdfkit';
import { CATALOG_TYPE_LABELS, formatAmount, POWER_SOURCE_LABELS, residualLoads, type BillingPeriod, type CatalogType, type ContractType, type PowerSource } from '@motorops/shared';
import { drawLogo } from '../organization/logo.js';
import type { ContractParty } from '../fleet/contract-pdf.js';

export interface OfferPdfInput {
  code: string;
  draft: boolean;
  logo?: Uint8Array | null;
  today: string;
  validUntil: string;
  currency: string;
  issuer: ContractParty;
  customer: ContractParty;
  /** Who prepared it: whom the customer asks for. */
  contact: string;
  notes: string | null;
  lines: {
    type: ContractType;
    quantity: number;
    amount: string;
    billingPeriod: BillingPeriod;
    months: number | null;
    includesMaintenance: boolean;
    details: string | null;
    model: {
      brand: string;
      model: string;
      type: CatalogType;
      power: PowerSource | null;
      capacityKg: number;
      loadCenterMm: number | null;
      maxLiftMm: number | null;
      loweredMastMm: number | null;
      widthMm: number | null;
      aisleMm: number | null;
      weightKg: number | null;
      residualLoads: string | null;
      sourceName: string;
      checkedOn: string;
    };
  }[];
}

const TYPE: Record<ContractType, string> = { SALE: 'Compra', RENTAL: 'Alquiler', RENTING: 'Renting', LEASING: 'Leasing' };
const PERIOD: Record<BillingPeriod, string> = { DAY: ' al día', WEEK: ' a la semana', MONTH: ' al mes', ONE_OFF: '' };
const day = (d: string) => d.split('-').reverse().join('/');
const number = (n: number, digits = 0) => n.toLocaleString('es-ES', { minimumFractionDigits: digits, maximumFractionDigits: 2, useGrouping: 'always' });
const metres = (mm: number | null) => mm && `${number(mm / 1000, 2)} m`;
const kilos = (kg: number | null) => kg && `${number(kg)} kg`;

/** Offer PDF: one sheet per proposal with its data and price, without adding them up (they are usually alternatives). */
export async function renderOfferPdf(i: OfferPdfInput): Promise<Buffer> {
  const doc = new PDFDocument({ size: 'A4', margin: 50, bufferPages: true, info: { Title: `Oferta ${i.code}`, Producer: 'MotorOps' } });
  const chunks: Buffer[] = [];
  doc.on('data', (chunk: Buffer) => chunks.push(chunk));
  const done = new Promise<Buffer>((resolve) => doc.on('end', () => resolve(Buffer.concat(chunks))));

  doc.font('Helvetica-Bold').fontSize(17).text('Oferta de maquinaria', 50, drawLogo(doc, i.logo));
  doc.font('Helvetica').fontSize(10).text(`Nº ${i.code} · ${day(i.today)} · Válida hasta el ${day(i.validUntil)}`);
  doc.moveDown(1.2);

  const top = doc.y;
  const party = (title: string, p: ContractParty, x: number, extra?: string) => {
    doc.font('Helvetica-Bold').fontSize(9).text(title, x, top);
    doc.font('Helvetica').fontSize(10).text(p.name, x, top + 14, { width: 230 });
    for (const line of [p.taxId && `NIF/CIF: ${p.taxId}`, p.address, p.email, p.phone, extra]) if (line) doc.text(line, { width: 230 });
    return doc.y;
  };
  doc.y = Math.max(party('OFRECE', i.issuer, 50, `Le atiende: ${i.contact}`), party('CLIENTE', i.customer, 315)) + 8;

  const room = (height: number) => {
    if (doc.y + height > 770) doc.addPage();
  };
  i.lines.forEach((l, n) => {
    const m = l.model;
    const facts = [
      ['Capacidad nominal', m.loadCenterMm ? `${kilos(m.capacityKg)} a ${number(m.loadCenterMm)} mm` : kilos(m.capacityKg)],
      ['Altura máxima de elevación', metres(m.maxLiftMm)],
      ['Pasillo de trabajo', metres(m.aisleMm)],
      ['Ancho', metres(m.widthMm)],
      ['Altura con el mástil bajado', metres(m.loweredMastMm)],
      ['Peso', kilos(m.weightKg)],
      ...residualLoads(m.residualLoads).map((r) => [`Levanta a ${metres(r.liftMm)}`, kilos(r.kg)]),
    ].filter((f): f is [string, string] => !!f[1]);
    const rows = Math.ceil(facts.length / 2);
    const details = l.details ? doc.font('Helvetica').fontSize(10).heightOfString(l.details, { width: 495 }) : 0;
    doc.moveDown(0.8);
    room(66 + rows * 15 + Math.min(details, 300));
    doc.font('Helvetica-Bold').fontSize(12).text(`${i.lines.length > 1 ? `${n + 1}. ` : ''}${m.brand} ${m.model}`, 50, doc.y);
    doc.font('Helvetica').fontSize(10).fillColor('#4b5563').text([CATALOG_TYPE_LABELS[m.type], m.power && POWER_SOURCE_LABELS[m.power]].filter(Boolean).join(', ').replace(/^./, (c) => c.toUpperCase())).fillColor('black');
    doc.moveDown(0.4);
    const y = doc.y;
    facts.forEach(([label, value], k) => {
      const [x, row] = [k < rows ? 50 : 305, y + (k % rows) * 15];
      doc.fontSize(9).fillColor('#4b5563').text(label, x, row, { width: 140, lineBreak: false }).fillColor('black').text(value, x + 145, row, { width: 95, align: 'right', lineBreak: false });
    });
    doc.y = y + rows * 15 + 4;
    if (l.details) doc.fontSize(10).text(l.details, 50, doc.y, { width: 495 }).moveDown(0.3);
    const price = [
      `${TYPE[l.type]}: ${l.quantity > 1 ? `${l.quantity} × ` : ''}${formatAmount(l.amount, 'es', i.currency)}${PERIOD[l.billingPeriod]}`,
      l.months && `a ${l.months} ${l.months === 1 ? 'mes' : 'meses'}`,
      l.type !== 'SALE' && (l.includesMaintenance ? 'mantenimiento incluido' : 'mantenimiento aparte'),
    ].filter(Boolean).join(', ');
    room(24);
    const box = doc.y;
    doc.rect(50, box, 495, 22).fill('#f3f4f6').fillColor('black');
    doc.font('Helvetica-Bold').fontSize(11).text(price, 58, box + 6, { width: 479, lineBreak: false });
    doc.x = 50;
    doc.y = box + 24;
  });

  if (i.notes) {
    doc.moveDown(1);
    room(50);
    doc.font('Helvetica-Bold').fontSize(11).text('Condiciones', 50, doc.y);
    doc.font('Helvetica').fontSize(10).text(i.notes, { width: 495 });
  }
  doc.moveDown(1);
  room(50);
  const sources = [...new Set(i.lines.map((l) => `${l.model.sourceName} (${day(l.model.checkedOn)})`))].join('; ');
  doc.font('Helvetica').fontSize(8).fillColor('#4b5563').text(
    `Precios sin impuestos. La capacidad nominal es con el mástil bajo: a más altura, la máquina levanta menos. Las medidas y prestaciones son las publicadas por el fabricante y se confirman en el pedido con el diagrama de cargas del mástil elegido. Fuentes: ${sources}.`,
    50,
    doc.y,
    { width: 495 },
  );

  const { count } = doc.bufferedPageRange();
  for (let p = 0; p < count; p++) {
    doc.switchToPage(p);
    if (i.draft) doc.save().rotate(-35, { origin: [300, 420] }).font('Helvetica-Bold').fontSize(78).fillColor('#9ca3af', 0.25).text('BORRADOR', 40, 380, { width: 520, align: 'center' }).restore();
    // Below the bottom margin: without setting it to zero, pdfkit would open another page.
    doc.page.margins.bottom = 0;
    doc.font('Helvetica').fontSize(8).fillColor('#6b7280', 1).text(`${i.code} · ${p + 1} / ${count}`, 50, 805, { width: 495, align: 'center', lineBreak: false });
  }
  doc.end();
  return done;
}
