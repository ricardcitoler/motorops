import { Body, ConflictException, Controller, Get, Injectable, NotFoundException, Param, ParseEnumPipe, ParseUUIDPipe, Post, StreamableFile, UnprocessableEntityException } from '@nestjs/common';
import { Can } from '@nestjs/authorization';
import { AuthenticationContext } from '@nestjs/authentication';
import PDFDocument from 'pdfkit';
import {
  CLOSED_WORK_ORDER_STATUSES,
  createSignatureSchema,
  SIGNATURE_DOCUMENT_TITLES,
  SIGNATURE_KINDS,
  SIGNATURE_TERMS,
  workOrderCode,
  type CreateSignatureInput,
  type SignatureKind,
  vehicleTag, countsHours,
} from '@motorops/shared';
import { PrismaService } from '../database/prisma.service.js';
import { drawLogo } from '../organization/logo.js';
import { isUsableSignature } from './signature-image.js';
import { WorkOrderPolicy } from './work-order.policy.js';
import { workOrderScope } from './work-order.scope.js';
import { WorkOrdersService } from './work-orders.service.js';

/**
 * Customer signature on a tablet when leaving the vehicle (deposit receipt) and when collecting it (handover certificate).
 * A digitised handwritten signature with the text they accepted, not a qualified electronic signature.
 */
@Injectable()
export class SignaturesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auth: AuthenticationContext,
    private readonly workOrders: WorkOrdersService,
  ) {}

  async create(workOrderId: string, input: CreateSignatureInput) {
    const user = this.auth.requireUser();
    const { organizationId } = user;
    const image = Buffer.from(input.image.slice(input.image.indexOf(',') + 1), 'base64');
    if (!isUsableSignature(image)) {
      throw new UnprocessableEntityException('The signature is not a valid PNG image');
    }
    await this.prisma.client.$transaction(async (tx) => {
      const [wo] = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM "WorkOrder" WHERE "organizationId" = ${organizationId}::uuid AND id = ${workOrderId}::uuid FOR UPDATE`;
      const workOrder = wo && (await tx.workOrder.findFirst({ where: { AND: [workOrderScope(user), { id: wo.id }] }, include: { vehicle: true } }));
      if (!workOrder) throw new NotFoundException('Work order not found');
      if (input.kind === 'RECEPTION' && CLOSED_WORK_ORDER_STATUSES.includes(workOrder.status)) {
        throw new ConflictException('The work order is closed: the drop-off receipt is signed at reception');
      }
      if (input.kind === 'DELIVERY' && !['COMPLETED', 'DELIVERED'].includes(workOrder.status)) {
        throw new ConflictException('The delivery certificate is signed with the work order completed');
      }
      const signature = await tx.workOrderSignature.create({
        data: {
          organizationId,
          workOrderId: workOrder.id,
          kind: input.kind,
          signerName: input.signerName,
          signerTaxId: input.signerTaxId ?? null,
          odometer: input.odometer ?? null,
          damages: input.damages ?? null,
          terms: SIGNATURE_TERMS[input.kind],
          image,
          createdByUserId: user.id,
        },
      });
      if (input.odometer != null) {
        if (input.kind === 'RECEPTION' && workOrder.odometerIn == null) {
          await tx.workOrder.update({ where: { id: workOrder.id }, data: { odometerIn: input.odometer } });
        }
        if (input.odometer > (workOrder.vehicle.odometer ?? 0)) {
          await tx.vehicle.update({ where: { id: workOrder.vehicleId }, data: { odometer: input.odometer } });
        }
      }
      await tx.auditEvent.create({
        data: { organizationId, actorUserId: user.id, action: `signature.${input.kind.toLowerCase()}`, resourceType: 'WorkOrder', resourceId: workOrder.id, after: { signatureId: signature.id, signerName: input.signerName } },
      });
    });
    return this.workOrders.get(workOrderId);
  }

  async pdf(workOrderId: string, kind: SignatureKind) {
    const user = this.auth.requireUser();
    const s = await this.prisma.client.workOrderSignature.findFirst({
      where: { organizationId: user.organizationId, kind, workOrder: { AND: [workOrderScope(user), { id: workOrderId }] } },
      include: { workOrder: { include: { vehicle: true, customer: true } }, organization: { include: { logo: true } } },
    });
    if (!s) throw new NotFoundException('That signature has not been collected');
    const code = workOrderCode(s.workOrder.number);
    const bytes = await renderSignaturePdf({
      logo: s.organization.logo?.data,
      title: SIGNATURE_DOCUMENT_TITLES[kind],
      workshop: [s.organization.legalName || s.organization.name, s.organization.taxId && `NIF/CIF: ${s.organization.taxId}`, s.organization.address].filter(Boolean) as string[],
      facts: [
        ['Orden de trabajo', code],
        [s.workOrder.vehicle.kind === 'MACHINE' ? 'Máquina' : 'Vehículo', `${vehicleTag(s.workOrder.vehicle)} · ${s.workOrder.vehicle.make} ${s.workOrder.vehicle.model}`],
        ['Cliente', s.workOrder.customer.name],
        ['Motivo', s.workOrder.complaint],
        [countsHours(s.workOrder.vehicle.kind) ? 'Horas de uso' : 'Kilómetros', s.odometer != null ? new Intl.NumberFormat('es-ES').format(s.odometer) : 'No indicado'],
        ['Daños o estado', s.damages ?? 'Sin observaciones'],
      ],
      signature: {
        terms: s.terms,
        signer: `${s.signerName}${s.signerTaxId ? ` · ${s.signerTaxId}` : ''}`,
        signedAt: new Intl.DateTimeFormat('es-ES', { timeZone: s.organization.timezone, dateStyle: 'long', timeStyle: 'short' }).format(s.signedAt),
        image: Buffer.from(s.image),
      },
    });
    return { bytes, filename: `${code}-${kind === 'RECEPTION' ? 'resguardo' : 'entrega'}.pdf` };
  }
}

/** A4 sheet with some data and the customer's signature: receipt, handover certificate and job sheet. */
export function renderSignaturePdf(input: {
  logo?: Uint8Array | null;
  title: string;
  workshop: string[];
  facts: [string, string][];
  /** null: not signed yet. */
  signature: { terms: string; signer: string; signedAt: string; image: Buffer } | null;
}): Promise<Buffer> {
  const doc = new PDFDocument({ size: 'A4', margin: 50, info: { Title: input.title, Producer: 'MotorOps' } });
  const chunks: Buffer[] = [];
  doc.on('data', (chunk: Buffer) => chunks.push(chunk));
  const done = new Promise<Buffer>((resolve) => doc.on('end', () => resolve(Buffer.concat(chunks))));
  doc.font('Helvetica-Bold').fontSize(18).text(input.title, 50, drawLogo(doc, input.logo));
  doc.font('Helvetica').fontSize(9).fillColor('#444');
  for (const line of input.workshop) doc.text(line, { width: 495 });
  doc.fillColor('#000').moveDown(1.5);
  for (const [label, value] of input.facts) {
    if (doc.y > 740) doc.addPage();
    const y = doc.y;
    doc.font('Helvetica-Bold').fontSize(10).text(label, 50, y, { width: 120 });
    doc.font('Helvetica').text(value, 175, y, { width: 370 });
    doc.moveDown(0.6);
  }
  if (input.signature) {
    doc.moveDown(1).font('Helvetica').fontSize(9).text(input.signature.terms, 50, doc.y, { width: 495, align: 'justify' });
    doc.moveDown(2);
    if (doc.y > 610) doc.addPage();
    const y = doc.y;
    doc.rect(50, y, 260, 120).strokeColor('#bbb').stroke();
    doc.image(input.signature.image, 55, y + 5, { fit: [250, 110], align: 'center', valign: 'center' });
    doc.font('Helvetica').fontSize(9).fillColor('#000').text(`Firmado por ${input.signature.signer}`, 50, y + 128).text(input.signature.signedAt);
  }
  doc.fontSize(7).fillColor('#666')
    .text(`${input.signature ? 'Firma manuscrita digitalizada. ' : ''}Documento generado por MotorOps; no presupone cumplimiento normativo.`, 50, 780, { width: 495, align: 'center' });
  doc.end();
  return done;
}

@Controller('work-orders/:id/signatures')
export class SignaturesController {
  constructor(private readonly signatures: SignaturesService) {}

  @Post()
  @Can(WorkOrderPolicy, 'create')
  create(@Param('id', ParseUUIDPipe) id: string, @Body({ schema: createSignatureSchema }) input: CreateSignatureInput) {
    return this.signatures.create(id, input);
  }

  @Get(':kind/pdf')
  @Can(WorkOrderPolicy, 'view')
  async pdf(@Param('id', ParseUUIDPipe) id: string, @Param('kind', new ParseEnumPipe(SIGNATURE_KINDS)) kind: SignatureKind) {
    const { bytes, filename } = await this.signatures.pdf(id, kind);
    return new StreamableFile(bytes, { type: 'application/pdf', disposition: `inline; filename="${filename}"` });
  }
}
