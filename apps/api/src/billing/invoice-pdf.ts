import PDFDocument from 'pdfkit';
import QRCode from 'qrcode';
import { drawLogo } from '../organization/logo.js';
import { documentTotals, formatAmount, formatDay, LINE_KIND_LABELS, type LineKind } from '@motorops/shared';

export interface Party {
  name: string;
  legalName?: string | null;
  taxId: string | null;
  address: string | null;
  email: string | null;
}

export interface InvoicePdfInput {
  code: string;
  /** URL of the VeriFactu tax QR. */
  qrUrl?: string;
  logo?: Uint8Array | null;
  issuedAt: Date;
  dueDate: Date;
  timeZone: string;
  issuer: Party;
  recipient: Party;
  reference: string;
  rectifies: { code: string; reason: string } | null;
  lines: { kind: LineKind; description: string; quantity: string; unitPrice: string; discountPct: string; taxRate: string; net: string }[];
}

// The same formats as the notification variables (shared).
const eur = (v: string) => formatAmount(v);
const num = (v: string, max = 3) => new Intl.NumberFormat('es-ES', { maximumFractionDigits: max }).format(Number(v));

/** Invoice PDF with standard fonts (Helvetica): generated once on issue and stored. */
export async function renderInvoicePdf(input: InvoicePdfInput): Promise<Buffer> {
  const qr = input.qrUrl ? await QRCode.toBuffer(input.qrUrl, { errorCorrectionLevel: 'M', margin: 0, scale: 8 }) : null;
  const doc = new PDFDocument({ size: 'A4', margin: 50, info: { Title: `Factura ${input.code}`, Producer: 'MotorOps' } });
  const chunks: Buffer[] = [];
  doc.on('data', (chunk: Buffer) => chunks.push(chunk));
  const done = new Promise<Buffer>((resolve) => doc.on('end', () => resolve(Buffer.concat(chunks))));
  const date = (d: Date) => formatDay(d, input.timeZone);
  const party = (title: string, p: Party, x: number, y: number) => {
    doc.font('Helvetica-Bold').fontSize(9).text(title, x, y);
    doc.font('Helvetica').fontSize(10).text(p.legalName || p.name, x, y + 14, { width: 230 });
    for (const line of [p.taxId && `NIF/CIF: ${p.taxId}`, p.address, p.email].filter(Boolean)) doc.text(line as string, { width: 230 });
  };

  const start = drawLogo(doc, input.logo);
  doc.font('Helvetica-Bold').fontSize(18).text(input.rectifies ? 'Factura rectificativa' : 'Factura', 50, start);
  doc.font('Helvetica').fontSize(10).text(`Nº ${input.code}`, 50, start + 24);
  doc.text(`Fecha de emisión: ${date(input.issuedAt)}`).text(`Vencimiento: ${date(input.dueDate)}`);
  // An invoice made by hand has no work order or vehicle.
  if (input.reference) doc.text(input.reference, { width: 380 });
  if (input.rectifies) doc.text(`Rectifica la factura ${input.rectifies.code}. Motivo: ${input.rectifies.reason}`, { width: 380 });
  if (qr) drawQr(doc, qr);
  const top = Math.max(doc.y + 20, qr ? 180 : 0);
  party('EMISOR', input.issuer, 50, top);
  party('CLIENTE', input.recipient, 315, top);

  // Table of items.
  const cols = [
    { title: 'Concepto', x: 50, w: 200, align: 'left' as const },
    { title: 'Cant.', x: 250, w: 45, align: 'right' as const },
    { title: 'Precio', x: 295, w: 65, align: 'right' as const },
    { title: 'Dto.', x: 360, w: 40, align: 'right' as const },
    { title: 'IVA', x: 400, w: 40, align: 'right' as const },
    { title: 'Importe', x: 440, w: 105, align: 'right' as const },
  ];
  let y = Math.max(doc.y, top + 80) + 20;
  doc.font('Helvetica-Bold').fontSize(9);
  for (const c of cols) doc.text(c.title, c.x, y, { width: c.w, align: c.align });
  doc.moveTo(50, y + 13).lineTo(545, y + 13).stroke();
  y += 20;
  doc.font('Helvetica').fontSize(9);
  for (const l of input.lines) {
    const cells = [
      `${LINE_KIND_LABELS[l.kind]}: ${l.description}`,
      num(l.quantity),
      eur(l.unitPrice),
      Number(l.discountPct) ? `${num(l.discountPct, 2)} %` : '',
      `${num(l.taxRate, 2)} %`,
      eur(l.net),
    ];
    const height = doc.heightOfString(cells[0], { width: cols[0].w });
    if (y + height > 720) {
      doc.addPage();
      y = 50;
    }
    cols.forEach((c, i) => doc.text(cells[i], c.x, y, { width: c.w, align: c.align }));
    y += height + 6;
  }

  // Tax bases, VAT amounts and total.
  const totals = documentTotals(input.lines);
  doc.moveTo(300, y).lineTo(545, y).stroke();
  y += 8;
  const row = (label: string, value: string, bold = false) => {
    doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(bold ? 11 : 9);
    doc.text(label, 300, y, { width: 140 }).text(value, 440, y, { width: 105, align: 'right' });
    y += bold ? 18 : 14;
  };
  for (const t of totals.taxes) {
    row(`Base imponible (IVA ${num(t.rate, 2)} %)`, eur(t.base));
    row(`Cuota IVA ${num(t.rate, 2)} %`, eur(t.tax));
  }
  row('Total', eur(totals.total), true);

  doc.font('Helvetica').fontSize(7).fillColor('#666')
    .text('Documento generado por MotorOps con datos de demostración. No presupone cumplimiento normativo.', 50, 780, { width: 495, align: 'center' });
  doc.end();
  return done;
}

const MM = 72 / 25.4;

/** Tax QR at the top right: 35 mm, M correction, with "QR tributario:" above and the VERI*FACTU caption below. */
function drawQr(doc: PDFKit.PDFDocument, png: Buffer) {
  const size = 35 * MM;
  const x = 545 - size;
  const y = 58;
  doc.font('Helvetica').fontSize(8).fillColor('#000').text('QR tributario:', x, y - 11, { width: size, align: 'center' });
  doc.image(png, x, y, { width: size, height: size });
  doc.fontSize(7).text('Factura verificable en la sede electrónica de la AEAT', x - 120, y + size + 4, { width: size + 120, align: 'right' });
  doc.font('Helvetica-Bold').fontSize(8).text('VERI*FACTU', x, doc.y + 1, { width: size, align: 'center' });
  doc.font('Helvetica').fontSize(10).fillColor('#000');
}
