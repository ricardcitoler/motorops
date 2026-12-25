import PDFDocument from 'pdfkit';
import { drawLogo } from '../organization/logo.js';
import { expectedTotal, formatAmount, type BillingPeriod, type ContractStatus, type ContractType } from '@motorops/shared';

export interface ContractParty {
  name: string;
  taxId: string | null;
  address: string | null;
  email: string | null;
  phone?: string | null;
}

export interface ContractPdfInput {
  logo?: Uint8Array | null;
  code: string;
  type: ContractType;
  status: ContractStatus;
  issuer: ContractParty;
  customer: ContractParty;
  machine: { code: string; category: string; make: string; model: string; serialNumber: string | null; year: number | null; capacityKg: number | null; powerSource: string | null; hourMeter: number | null };
  startDate: string;
  endDate: string | null;
  amount: string;
  billingPeriod: BillingPeriod;
  deposit: string | null;
  residualValue: string | null;
  financeCompany: string | null;
  includesMaintenance: boolean;
  hourMeterStart: number | null;
  hourMeterEnd: number | null;
  notes: string | null;
  /** Issue date of the document (`YYYY-MM-DD`, workshop's time zone). */
  today: string;
}

const TITLES: Record<ContractType, string> = {
  RENTAL: 'Contrato de alquiler de maquinaria',
  SALE: 'Contrato de compraventa de maquinaria',
  RENTING: 'Contrato de renting de maquinaria',
  LEASING: 'Contrato de arrendamiento financiero (leasing)',
};
const PERIOD: Record<BillingPeriod, string> = { DAY: 'por día', WEEK: 'por semana', MONTH: 'al mes', ONE_OFF: 'pago único' };
export const CATEGORY_LABELS: Record<string, string> = {
  FORKLIFT: 'Carretilla elevadora',
  PALLET_TRUCK: 'Transpaleta',
  STACKER: 'Apilador',
  ELECTRIC_VEHICLE: 'Vehículo eléctrico',
  ATTACHMENT: 'Implemento',
  OTHER: 'Otra',
};
const POWER: Record<string, string> = { ELECTRIC: 'eléctrica', DIESEL: 'diésel', LPG: 'GLP', MANUAL: 'manual' };
const STATUS_NOTE: Partial<Record<ContractStatus, string>> = { DRAFT: 'BORRADOR', CANCELLED: 'ANULADO' };

const day = (d: string) => d.split('-').reverse().join('/');
const eur = (v: string) => formatAmount(v);

/** General clauses per type: an indicative model the workshop must review; it is not legal advice. */
function clauses(i: ContractPdfInput): string[] {
  const common = [
    'El cliente recibe la máquina en buen estado de funcionamiento, con la documentación y los accesorios indicados, y se compromete a usarla conforme a su manual, por personal formado y autorizado, y dentro de su capacidad nominal.',
    'Las averías o daños causados por un uso indebido, golpes o falta de cuidado corren a cargo del cliente. Cualquier incidencia se comunicará al taller en un plazo de 24 horas.',
  ];
  switch (i.type) {
    case 'RENTAL':
      return [
        ...common,
        'La máquina se devolverá en la fecha pactada, limpia y con la batería cargada o el depósito al mismo nivel de entrega. Cada periodo empezado se factura completo.',
        i.deposit ? `La fianza de ${eur(i.deposit)} se devuelve a la devolución de la máquina, descontados los daños o consumos pendientes.` : 'No se pacta fianza.',
      ];
    case 'SALE':
      return [
        'La máquina se vende en el estado que el cliente declara conocer, con la garantía legal que corresponda. La propiedad se transmite con el pago completo del precio.',
        'El taller entrega la documentación técnica, el manual y las llaves o cargadores disponibles.',
      ];
    case 'RENTING':
      return [
        ...common,
        `La cuota mensual se paga por adelantado durante todo el plazo pactado${i.includesMaintenance ? ' e incluye el mantenimiento preventivo y correctivo por desgaste normal' : ''}. Al final del plazo la máquina se devuelve al taller.`,
      ];
    case 'LEASING':
      return [
        ...common,
        `El cliente paga una cuota mensual durante el plazo pactado${i.residualValue ? ` y, al terminar, puede ejercer la opción de compra por ${eur(i.residualValue)}` : ''}. Hasta entonces la propiedad sigue siendo ${i.financeCompany ? `de ${i.financeCompany}` : 'del arrendador'}.`,
      ];
  }
}

/** Contract PDF with standard fonts. Generated on request, so it always reflects the current state. */
export async function renderContractPdf(i: ContractPdfInput): Promise<Buffer> {
  const doc = new PDFDocument({ size: 'A4', margin: 50, info: { Title: `${TITLES[i.type]} ${i.code}`, Producer: 'MotorOps' } });
  const chunks: Buffer[] = [];
  doc.on('data', (chunk: Buffer) => chunks.push(chunk));
  const done = new Promise<Buffer>((resolve) => doc.on('end', () => resolve(Buffer.concat(chunks))));

  const mark = STATUS_NOTE[i.status];
  if (mark) {
    doc.save().rotate(-35, { origin: [300, 420] }).font('Helvetica-Bold').fontSize(78).fillColor('#e5e7eb').text(mark, 40, 380, { width: 520, align: 'center' }).restore();
    doc.fillColor('black');
  }

  doc.font('Helvetica-Bold').fontSize(17).text(TITLES[i.type], 50, drawLogo(doc, i.logo));
  doc.font('Helvetica').fontSize(10).text(`Nº ${i.code} · Emitido el ${day(i.today)}`);
  doc.moveDown(1.2);

  const top = doc.y;
  const party = (title: string, p: ContractParty, x: number) => {
    doc.font('Helvetica-Bold').fontSize(9).text(title, x, top);
    doc.font('Helvetica').fontSize(10).text(p.name, x, top + 14, { width: 230 });
    for (const line of [p.taxId && `NIF/CIF: ${p.taxId}`, p.address, p.email, p.phone].filter(Boolean)) doc.text(line as string, { width: 230 });
    return doc.y;
  };
  const bottom = Math.max(party(i.type === 'SALE' ? 'VENDEDOR' : 'ARRENDADOR', i.issuer, 50), party(i.type === 'SALE' ? 'COMPRADOR' : 'CLIENTE', i.customer, 315));

  const section = (title: string) => {
    doc.moveDown(1);
    doc.font('Helvetica-Bold').fontSize(11).text(title, 50, doc.y);
    doc.moveTo(50, doc.y + 2).lineTo(545, doc.y + 2).strokeColor('#d1d5db').stroke().strokeColor('black');
    doc.moveDown(0.5);
  };
  const row = (label: string, value: string | null | undefined) => {
    if (!value) return;
    const y = doc.y;
    doc.font('Helvetica').fontSize(10).fillColor('#4b5563').text(label, 50, y, { width: 160 });
    doc.fillColor('black').text(value, 215, y, { width: 330 });
    doc.moveDown(0.25);
  };

  doc.y = bottom + 10;
  const m = i.machine;
  section('Máquina');
  row('Número de flota', m.code);
  row('Tipo', CATEGORY_LABELS[m.category] ?? m.category);
  row('Marca y modelo', `${m.make} ${m.model}`);
  row('Número de serie', m.serialNumber);
  row('Año', m.year?.toString());
  row('Capacidad', m.capacityKg !== null ? `${m.capacityKg} kg` : null);
  row('Energía', m.powerSource && POWER[m.powerSource]);
  const delivered = i.hourMeterStart ?? m.hourMeter;
  row('Horómetro a la entrega', delivered !== null ? `${delivered} h` : null);
  row('Horómetro a la devolución', i.hourMeterEnd !== null ? `${i.hourMeterEnd} h` : null);

  section('Condiciones económicas y plazo');
  if (i.type === 'SALE') {
    row('Fecha de la venta', day(i.startDate));
    row('Precio', `${eur(i.amount)} (impuestos no incluidos)`);
  } else {
    row('Inicio', day(i.startDate));
    row('Fin', i.endDate ? day(i.endDate) : 'Indefinido, hasta la devolución');
    row(i.type === 'RENTAL' ? 'Tarifa' : 'Cuota', `${eur(i.amount)} ${PERIOD[i.billingPeriod]} (impuestos no incluidos)`);
    const total = expectedTotal(i);
    row('Total previsto', total && `${eur(total)} (impuestos no incluidos)`);
    row('Fianza', i.deposit && eur(i.deposit));
    row('Opción de compra', i.residualValue && eur(i.residualValue));
    row('Entidad financiera', i.financeCompany);
    row('Mantenimiento', i.type === 'RENTAL' ? null : i.includesMaintenance ? 'Incluido en la cuota' : 'No incluido');
  }

  section('Condiciones generales');
  doc.font('Helvetica').fontSize(9.5);
  clauses(i).forEach((c, n) => {
    doc.text(`${n + 1}. ${c}`, 50, doc.y, { width: 495, align: 'justify' });
    doc.moveDown(0.4);
  });
  if (i.notes) {
    section('Observaciones');
    doc.font('Helvetica').fontSize(10).text(i.notes, 50, doc.y, { width: 495 });
  }

  if (doc.y > 650) doc.addPage();
  const y = Math.max(doc.y + 50, 680);
  doc.font('Helvetica').fontSize(9);
  doc.moveTo(50, y).lineTo(250, y).stroke().text(`Por ${i.issuer.name}`, 50, y + 5, { width: 200 });
  doc.moveTo(345, y).lineTo(545, y).stroke().text(`Por ${i.customer.name}`, 345, y + 5, { width: 200 });
  doc.fontSize(7).fillColor('#6b7280').text('Modelo orientativo generado por MotorOps: revisa las cláusulas con tu asesor antes de usarlo.', 50, 765, { width: 495, align: 'center', lineBreak: false });

  doc.end();
  return done;
}
