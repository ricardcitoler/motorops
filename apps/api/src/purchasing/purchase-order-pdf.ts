import PDFDocument from 'pdfkit';
import { formatAmount, formatDay } from '@motorops/shared';
import type { Party } from '../billing/invoice-pdf.js';
import { drawLogo } from '../organization/logo.js';

export interface PurchaseOrderPdfInput {
  code: string;
  logo?: Uint8Array | null;
  date: Date;
  expectedAt: Date | null;
  timeZone: string;
  buyer: Party;
  supplier: { name: string; taxId: string | null; contactName: string | null; email: string | null; phone: string | null };
  lines: { sku: string; name: string; brand: string | null; manufacturerRef: string | null; quantity: string; unit: string; unitCost: string; net: string }[];
  total: string;
  /** It is a return of what arrived with that delivery note, not an order. */
  returned?: { note: string; reason: string; reference: string | null };
}

const num = (v: string) => new Intl.NumberFormat('es-ES', { maximumFractionDigits: 3 }).format(Number(v));
/** The cost allows four decimals; the amount, two. */
const cost = (v: string) => `${new Intl.NumberFormat('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 4 }).format(Number(v))} €`;

/** PDF of the order for the supplier, or of what is returned to them. It does not carry the order's notes or work orders: those belong to the workshop. */
export async function renderPurchaseOrderPdf(input: PurchaseOrderPdfInput): Promise<Buffer> {
  const { returned } = input;
  const title = returned ? 'Devolución de mercancía' : 'Pedido';
  const doc = new PDFDocument({ size: 'A4', margin: 50, info: { Title: `${title} ${input.code}`, Producer: 'MotorOps' } });
  const chunks: Buffer[] = [];
  doc.on('data', (chunk: Buffer) => chunks.push(chunk));
  const done = new Promise<Buffer>((resolve) => doc.on('end', () => resolve(Buffer.concat(chunks))));
  const party = (title: string, lines: (string | null | false)[], x: number, y: number) => {
    doc.font('Helvetica-Bold').fontSize(9).text(title, x, y);
    doc.font('Helvetica').fontSize(10).y = y + 14;
    for (const line of lines) if (line) doc.text(line, x, doc.y, { width: 230 });
    return doc.y;
  };

  const start = drawLogo(doc, input.logo);
  doc.font('Helvetica-Bold').fontSize(18).text(title, 50, start);
  doc.font('Helvetica').fontSize(10).text(`Nº ${input.code}`, 50, start + 24);
  doc.text(`Fecha: ${formatDay(input.date, input.timeZone)}`);
  if (input.expectedAt) doc.text(`Entrega prevista: ${formatDay(input.expectedAt, input.timeZone)}`);
  if (returned) {
    doc.text(`Albarán de compra: ${returned.note}`);
    if (returned.reference) doc.text(`Su referencia: ${returned.reference}`);
    doc.text(`Motivo: ${returned.reason}`, { width: 495 });
  }
  const top = doc.y + 20;
  const { buyer, supplier } = input;
  const left = party(returned ? 'DEVUELTO POR' : 'PEDIDO POR', [buyer.legalName || buyer.name, buyer.taxId && `NIF/CIF: ${buyer.taxId}`, buyer.address, buyer.email], 50, top);
  const right = party('PROVEEDOR', [supplier.name, supplier.taxId && `NIF/CIF: ${supplier.taxId}`, supplier.contactName, supplier.phone, supplier.email], 315, top);

  const cols = [
    { title: 'Referencia', x: 50, w: 105, align: 'left' as const },
    { title: 'Descripción', x: 160, w: 185, align: 'left' as const },
    { title: 'Cantidad', x: 350, w: 60, align: 'right' as const },
    { title: 'Precio', x: 410, w: 65, align: 'right' as const },
    { title: 'Importe', x: 475, w: 70, align: 'right' as const },
  ];
  let y = Math.max(left, right) + 20;
  doc.font('Helvetica-Bold').fontSize(9);
  for (const c of cols) doc.text(c.title, c.x, y, { width: c.w, align: c.align });
  doc.moveTo(50, y + 13).lineTo(545, y + 13).stroke();
  y += 20;
  doc.font('Helvetica').fontSize(9);
  for (const l of input.lines) {
    // The manufacturer's reference is the one the supplier understands; the SKU is the workshop's.
    const cells = [l.manufacturerRef ?? l.sku, [l.name, l.brand].filter(Boolean).join(' · '), `${num(l.quantity)} ${l.unit}`, cost(l.unitCost), formatAmount(l.net)];
    const height = Math.max(...cells.map((c, i) => doc.heightOfString(c, { width: cols[i].w })));
    if (y + height > 740) {
      doc.addPage();
      y = 50;
    }
    cols.forEach((c, i) => doc.text(cells[i], c.x, y, { width: c.w, align: c.align }));
    y += height + 6;
  }
  if (y > 730) {
    doc.addPage();
    y = 50;
  }
  doc.moveTo(300, y).lineTo(545, y).stroke();
  doc.font('Helvetica-Bold').fontSize(11);
  doc.text('Total sin IVA', 300, y + 8, { width: 140 }).text(formatAmount(input.total), 440, y + 8, { width: 105, align: 'right' });
  doc.end();
  return done;
}
