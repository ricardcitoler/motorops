import { Body, ConflictException, Controller, Get, HttpCode, Injectable, NotFoundException, Param, ParseEnumPipe, ParseUUIDPipe, Post, Put, StreamableFile, UnprocessableEntityException } from '@nestjs/common';
import { AuthenticationContext } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import type { Prisma } from '@motorops/db';
import {
  fleetContractCode,
  HANDOVER_KINDS,
  HANDOVER_POINT_LABELS,
  HANDOVER_TERMS,
  HANDOVER_TITLES,
  newDamages,
  saveHandoverSchema,
  signHandoverSchema,
  type HandoverCheck,
  type HandoverDto,
  type HandoverKind,
  type SaveHandoverInput,
  type SignHandoverInput,
} from '@motorops/shared';
import { PrismaService } from '../database/prisma.service.js';
import { isUsableSignature } from '../work-orders/signature-image.js';
import { renderSignaturePdf } from '../work-orders/signatures.js';
import { FleetPolicy } from './fleet.policy.js';

const include = { createdBy: { select: { name: true } } } satisfies Prisma.FleetHandoverInclude;
type Row = Prisma.FleetHandoverGetPayload<{ include: typeof include; omit: { image: true } }>;

/**
 * Delivery and return of a contract's machine: checklist, hours, photos and customer signature.
 * Once signed it does not change (trigger). See docs/adr/0052.
 */
@Injectable()
export class HandoversService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auth: AuthenticationContext,
  ) {}

  async list(contractId: string): Promise<HandoverDto[]> {
    const { organizationId } = this.auth.requireUser();
    const contract = await this.prisma.client.fleetContract.findUnique({
      where: { organizationId_id: { organizationId, id: contractId } },
      select: { handovers: { include, omit: { image: true }, orderBy: { kind: 'asc' } } },
    });
    if (!contract) throw new NotFoundException('Contract not found');
    return contract.handovers.map(toDto);
  }

  async save(contractId: string, kind: HandoverKind, input: SaveHandoverInput) {
    const { organizationId, id: createdByUserId } = this.auth.requireUser();
    const key = { organizationId, contractId, kind };
    return this.prisma.client.$transaction(async (tx) => {
      const contract = await this.lock(tx, contractId, kind);
      const hourMeter = input.hourMeter ?? null;
      if (kind === 'RETURN' && hourMeter !== null && contract.hourMeterStart !== null && hourMeter < contract.hourMeterStart) {
        throw new UnprocessableEntityException(`The hours cannot be lower than at handover (${contract.hourMeterStart} h)`);
      }
      const data = { hourMeter, checks: input.checks as Prisma.InputJsonValue, remarks: input.remarks ?? null };
      const row = await tx.fleetHandover.upsert({ where: { organizationId_contractId_kind: key }, create: { ...key, ...data, createdByUserId }, update: data, include, omit: { image: true } });
      if (hourMeter !== null) {
        const where = { organizationId_id: { organizationId, id: contractId } };
        if (kind === 'DELIVERY') await tx.fleetContract.update({ where, data: { hourMeterStart: hourMeter } });
        // With the contract still active the hours are carried over on closing; if it is already closed, they are completed here.
        else if (contract.status === 'CLOSED') {
          await tx.fleetContract.update({ where, data: { hourMeterEnd: hourMeter } });
          await tx.machine.updateMany({ where: { organizationId, id: contract.machineId, OR: [{ hourMeter: null }, { hourMeter: { lt: hourMeter } }] }, data: { hourMeter } });
        }
      }
      return toDto(row);
    });
  }

  async sign(contractId: string, kind: HandoverKind, input: SignHandoverInput) {
    const { organizationId, id: actorUserId } = this.auth.requireUser();
    const image = Buffer.from(input.image.slice(input.image.indexOf(',') + 1), 'base64');
    if (!isUsableSignature(image)) throw new UnprocessableEntityException('The signature is not a valid PNG image');
    return this.prisma.client.$transaction(async (tx) => {
      await this.lock(tx, contractId, kind);
      const where = { organizationId_contractId_kind: { organizationId, contractId, kind } };
      if (!(await tx.fleetHandover.count({ where: { organizationId, contractId, kind } }))) throw new ConflictException('Save the machine check first');
      const row = await tx.fleetHandover.update({
        where,
        data: { signerName: input.signerName, signerTaxId: input.signerTaxId ?? null, customerRemarks: input.remarks ?? null, terms: HANDOVER_TERMS[kind], image, signedAt: new Date() },
        include,
        omit: { image: true },
      });
      await tx.auditEvent.create({
        data: { organizationId, actorUserId, action: `signature.fleet${kind === 'DELIVERY' ? 'Delivery' : 'Return'}`, resourceType: 'FleetContract', resourceId: contractId, after: { signerName: input.signerName } },
      });
      return toDto(row);
    });
  }

  async pdf(contractId: string, kind: HandoverKind) {
    const { organizationId } = this.auth.requireUser();
    const c = await this.prisma.client.fleetContract.findUnique({
      where: { organizationId_id: { organizationId, id: contractId } },
      include: { handovers: { include }, machine: true, customer: true, organization: { include: { logo: true } } },
    });
    const h = c?.handovers.find((x) => x.kind === kind);
    if (!c || !h) throw new NotFoundException('That check has not been done');
    const org = c.organization;
    const code = fleetContractCode(c.number);
    const checks = h.checks as unknown as HandoverCheck[];
    const line = (k: HandoverCheck) => `${HANDOVER_POINT_LABELS[k.point]}${k.note ? `: ${k.note}` : ''}`;
    const list = (result: HandoverCheck['result']) => checks.filter((k) => k.result === result).map(line);
    const delivery = c.handovers.find((x) => x.kind === 'DELIVERY');
    const fresh = kind === 'RETURN' && delivery ? newDamages(delivery.checks as unknown as HandoverCheck[], checks) : [];
    const date = (d: Date, timeStyle?: 'short') => new Intl.DateTimeFormat('es-ES', { timeZone: org.timezone, dateStyle: 'long', timeStyle }).format(d);
    const facts: [string, string | null][] = [
      ['Contrato', code],
      ['Cliente', c.customer.name],
      ['Máquina', `${c.machine.code} · ${c.machine.make} ${c.machine.model}${c.machine.serialNumber ? ` · N.º de serie ${c.machine.serialNumber}` : ''}`],
      ['Fecha', date(h.signedAt ?? h.updatedAt)],
      ['Horas de la máquina', h.hourMeter !== null ? new Intl.NumberFormat('es-ES').format(h.hourMeter) : null],
      ['Correcto', list('OK').join('\n')],
      ['Con daños', list('DAMAGED').join('\n') || 'Ninguno'],
      ['Daños que no estaban al entregar', fresh.map(line).join('\n')],
      ['Observaciones', h.remarks],
      ['Observaciones del cliente', h.customerRemarks],
    ];
    const bytes = await renderSignaturePdf({
      logo: org.logo?.data,
      title: HANDOVER_TITLES[kind],
      workshop: [org.legalName || org.name, org.taxId && `NIF/CIF: ${org.taxId}`, org.address].filter(Boolean) as string[],
      facts: facts.filter((f): f is [string, string] => !!f[1]),
      signature:
        h.signedAt && h.image
          ? { terms: h.terms!, signer: `${h.signerName}${h.signerTaxId ? ` · ${h.signerTaxId}` : ''}`, signedAt: date(h.signedAt, 'short'), image: Buffer.from(h.image) }
          : null,
    });
    return { bytes, filename: `${code}-${kind === 'DELIVERY' ? 'entrega' : 'devolucion'}.pdf` };
  }

  /** Locks the contract: saving and signing at the same time do not cross, nor with activating or closing it. */
  private async lock(tx: Prisma.TransactionClient, id: string, kind: HandoverKind) {
    const { organizationId } = this.auth.requireUser();
    await tx.$queryRaw`SELECT 1 FROM "FleetContract" WHERE "organizationId" = ${organizationId}::uuid AND id = ${id}::uuid FOR UPDATE`;
    const contract = await tx.fleetContract.findUnique({
      where: { organizationId_id: { organizationId, id } },
      select: { type: true, status: true, machineId: true, hourMeterStart: true, handovers: { where: { kind }, select: { signedAt: true } } },
    });
    if (!contract) throw new NotFoundException('Contract not found');
    if (kind === 'DELIVERY' && contract.status !== 'DRAFT' && contract.status !== 'ACTIVE') throw new ConflictException('The contract is closed: the handover can no longer be changed');
    if (kind === 'RETURN' && contract.type === 'SALE') throw new ConflictException('A sale has no return');
    if (kind === 'RETURN' && contract.status !== 'ACTIVE' && contract.status !== 'CLOSED') throw new ConflictException('The return is done with the contract active or closed');
    if (contract.handovers[0]?.signedAt) throw new ConflictException('The customer has already signed it: it cannot be changed');
    return contract;
  }
}

function toDto(h: Row): HandoverDto {
  return {
    id: h.id,
    kind: h.kind,
    hourMeter: h.hourMeter,
    checks: h.checks as unknown as HandoverCheck[],
    remarks: h.remarks,
    createdByName: h.createdBy.name,
    updatedAt: h.updatedAt.toISOString(),
    signature: h.signedAt ? { signerName: h.signerName!, remarks: h.customerRemarks, signedAt: h.signedAt.toISOString() } : null,
  };
}

const KindPipe = () => Param('kind', new ParseEnumPipe(HANDOVER_KINDS));

@Controller('fleet/contracts/:id/handovers')
export class HandoversController {
  constructor(private readonly handovers: HandoversService) {}

  @Get()
  @Can(FleetPolicy, 'viewContracts')
  list(@Param('id', ParseUUIDPipe) id: string) {
    return this.handovers.list(id);
  }

  @Put(':kind')
  @Can(FleetPolicy, 'handover')
  save(@Param('id', ParseUUIDPipe) id: string, @KindPipe() kind: HandoverKind, @Body({ schema: saveHandoverSchema }) body: SaveHandoverInput) {
    return this.handovers.save(id, kind, body);
  }

  @Post(':kind/signature')
  @Can(FleetPolicy, 'handover')
  @HttpCode(201)
  sign(@Param('id', ParseUUIDPipe) id: string, @KindPipe() kind: HandoverKind, @Body({ schema: signHandoverSchema }) body: SignHandoverInput) {
    return this.handovers.sign(id, kind, body);
  }

  @Get(':kind/pdf')
  @Can(FleetPolicy, 'viewContracts')
  async pdf(@Param('id', ParseUUIDPipe) id: string, @KindPipe() kind: HandoverKind) {
    const { bytes, filename } = await this.handovers.pdf(id, kind);
    return new StreamableFile(bytes, { type: 'application/pdf', disposition: `inline; filename="${filename}"` });
  }
}
