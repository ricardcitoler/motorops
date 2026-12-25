import { Body, ConflictException, Controller, Delete, Get, HttpCode, Injectable, NotFoundException, Param, ParseUUIDPipe, Post, Put, Query, StreamableFile, UnprocessableEntityException } from '@nestjs/common';
import { AuthenticationContext } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import type { Prisma } from '@motorops/db';
import {
  closeReviewSchema,
  createReviewSchema,
  dateInZone,
  REVIEW_NOTICE,
  REVIEW_POINT_LABELS,
  REVIEW_POINTS,
  REVIEW_VERDICT_LABELS,
  REVIEW_ZONES,
  reviewCode,
  reviewQuerySchema,
  saveReviewSchema,
  type CloseReviewInput,
  type CreateReviewInput,
  type ReviewCheck,
  type ReviewDto,
  type ReviewPoint,
  type SaveReviewInput,
  vehicleTag,
} from '@motorops/shared';
import { PrismaService } from '../database/prisma.service.js';
import { renderSignaturePdf } from '../work-orders/signatures.js';
import { FleetPolicy } from './fleet.policy.js';

const include = {
  machine: { select: { code: true, make: true, model: true, serialNumber: true, hourMeter: true } },
  vehicle: { select: { plate: true, vin: true, make: true, model: true, odometer: true, customer: { select: { name: true } } } },
  createdBy: { select: { name: true } },
  closedBy: { select: { name: true } },
} satisfies Prisma.MachineReviewInclude;
type Row = Prisma.MachineReviewGetPayload<{ include: typeof include }>;

/** Periodic review of the forklifts, the workshop's and the customers'. Once finished it does not change (trigger). See docs/adr/0055. */
@Injectable()
export class ReviewsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auth: AuthenticationContext,
  ) {}

  private get db() {
    return this.prisma.client;
  }

  /** History of a machine, latest first. */
  async list({ machineId, vehicleId }: CreateReviewInput): Promise<ReviewDto[]> {
    const { organizationId } = this.auth.requireUser();
    // ponytail: the last 100; at one a year there is no need to paginate.
    const rows = await this.db.machineReview.findMany({ where: { organizationId, machineId, vehicleId }, include, orderBy: { number: 'desc' }, take: 100 });
    return rows.map(toDto);
  }

  async get(id: string) {
    return toDto(await this.find(id));
  }

  /** Opens the sheet, or returns the unfinished one there is. */
  async create(target: CreateReviewInput) {
    const { organizationId, id: createdByUserId } = this.auth.requireUser();
    const { machineId, vehicleId } = target;
    return this.db.$transaction(async (tx) => {
      // The organization's counter queues two people opening it at the same time.
      const { machineReviewSeq: number } = await tx.organization.update({ where: { id: organizationId }, data: { machineReviewSeq: { increment: 1 } }, select: { machineReviewSeq: true } });
      const open = await tx.machineReview.findFirst({ where: { organizationId, machineId, vehicleId, closedAt: null }, include });
      if (open) return toDto(open);
      let hourMeter: number | null;
      if (machineId) {
        const m = await tx.machine.findUnique({ where: { organizationId_id: { organizationId, id: machineId } }, select: { hourMeter: true } });
        if (!m) throw new NotFoundException('Machine not found');
        hourMeter = m.hourMeter;
      } else {
        const v = await tx.vehicle.findUnique({ where: { organizationId_id: { organizationId, id: vehicleId! } }, select: { kind: true, odometer: true } });
        if (!v) throw new NotFoundException('Machine not found');
        if (v.kind !== 'MACHINE') throw new UnprocessableEntityException('This sheet is for forklifts and other machines, not for vehicles');
        hourMeter = v.odometer;
      }
      return toDto(await tx.machineReview.create({ data: { organizationId, number, machineId, vehicleId, hourMeter, createdByUserId }, include }));
    });
  }

  async save(id: string, input: SaveReviewInput) {
    const { organizationId } = this.auth.requireUser();
    await this.find(id);
    const { count } = await this.db.machineReview.updateMany({
      where: { organizationId, id, closedAt: null },
      data: { hourMeter: input.hourMeter ?? null, checks: input.checks as Prisma.InputJsonValue, remarks: input.remarks ?? null },
    });
    if (!count) throw new ConflictException('The inspection is already finished: it cannot be changed');
    return this.get(id);
  }

  async close(id: string, { verdict, nextDueOn }: CloseReviewInput) {
    const { organizationId, id: userId } = this.auth.requireUser();
    const { timezone } = await this.db.organization.findUniqueOrThrow({ where: { id: organizationId }, select: { timezone: true } });
    const today = dateInZone(new Date(), timezone);
    if (nextDueOn && nextDueOn <= today) throw new UnprocessableEntityException('The next inspection has to be after today');
    await this.db.$transaction(async (tx) => {
      const { count } = await tx.machineReview.updateMany({
        where: { organizationId, id, closedAt: null, NOT: { checks: { equals: [] } } },
        data: { verdict, reviewedOn: day(today), nextDueOn: nextDueOn ? day(nextDueOn) : null, closedAt: new Date(), closedByUserId: userId },
      });
      const r = await tx.machineReview.findUnique({ where: { organizationId_id: { organizationId, id } } });
      if (!r) throw new NotFoundException('Inspection not found');
      if (!count) throw new ConflictException(r.closedAt ? 'The inspection is already finished' : 'Mark and save a point first');
      const { hourMeter } = r;
      if (r.machineId) {
        const where = { organizationId, id: r.machineId };
        if (hourMeter !== null) await tx.machine.updateMany({ where: { ...where, OR: [{ hourMeter: null }, { hourMeter: { lt: hourMeter } }] }, data: { hourMeter } });
        // So that nobody rents it meanwhile: it stays "to be checked" until repaired or passed.
        if (verdict === 'UNFIT') await tx.machine.updateMany({ where: { ...where, status: 'AVAILABLE' }, data: { status: 'REVIEW' } });
      } else if (hourMeter !== null) {
        await tx.vehicle.updateMany({ where: { organizationId, id: r.vehicleId!, OR: [{ odometer: null }, { odometer: { lt: hourMeter } }] }, data: { odometer: hourMeter } });
      }
      await tx.auditEvent.create({ data: { organizationId, actorUserId: userId, action: 'machineReview.close', resourceType: 'MachineReview', resourceId: id, after: { code: reviewCode(r.number), verdict } } });
    });
    return this.get(id);
  }

  /** Only an unfinished sheet, opened by mistake. */
  async remove(id: string) {
    const { organizationId } = this.auth.requireUser();
    await this.find(id);
    const { count } = await this.db.machineReview.deleteMany({ where: { organizationId, id, closedAt: null } });
    if (!count) throw new ConflictException('The inspection is already finished: it cannot be deleted');
  }

  async pdf(id: string) {
    const { organizationId } = this.auth.requireUser();
    const r = await this.find(id);
    if (!r.closedAt) throw new ConflictException('Finish the inspection first');
    const org = await this.db.organization.findUniqueOrThrow({ where: { id: organizationId }, include: { logo: true } });
    const dto = toDto(r);
    const by = new Map(dto.checks.map((c) => [c.point, c]));
    const line = (p: ReviewPoint) => {
      const c = by.get(p)!;
      return `${c.result === 'OK' ? 'Correcto' : 'DEFECTO'} · ${REVIEW_POINT_LABELS[p]}${c.note ? `: ${c.note}` : ''}`;
    };
    const date = (d: Date) => new Intl.DateTimeFormat('es-ES', { timeZone: 'UTC', dateStyle: 'long' }).format(d);
    const facts: [string, string | null][] = [
      ['Hoja', dto.code],
      ['Máquina', [r.machine?.code, dto.name, (r.machine?.serialNumber ?? r.vehicle?.vin) && `N.º de serie ${r.machine?.serialNumber ?? r.vehicle?.vin}`].filter(Boolean).join(' · ')],
      ['Cliente', dto.customerName],
      ['Fecha', date(r.reviewedOn!)],
      ['Horas de la máquina', r.hourMeter !== null ? new Intl.NumberFormat('es-ES').format(r.hourMeter) : null],
      ['Revisada por', dto.byName],
      ['Resultado', REVIEW_VERDICT_LABELS[r.verdict!]],
      ...Object.values(REVIEW_ZONES).map((z): [string, string] => [z.label, (Object.keys(z.points) as ReviewPoint[]).filter((p) => by.has(p)).map(line).join('\n')]),
      ['Sin mirar o no lo lleva', REVIEW_POINTS.filter((p) => !by.has(p)).map((p) => REVIEW_POINT_LABELS[p]).join(', ')],
      ['Observaciones', r.remarks],
      ['Próxima revisión', r.nextDueOn && date(r.nextDueOn)],
      ['Sobre esta hoja', REVIEW_NOTICE],
    ];
    const bytes = await renderSignaturePdf({
      logo: org.logo?.data,
      title: 'Revisión periódica de la máquina',
      workshop: [org.legalName || org.name, org.taxId && `NIF/CIF: ${org.taxId}`, org.address].filter(Boolean) as string[],
      facts: facts.filter((f): f is [string, string] => !!f[1]),
      signature: null,
    });
    return { bytes, filename: `${dto.code}.pdf` };
  }

  private async find(id: string) {
    const { organizationId } = this.auth.requireUser();
    const row = await this.db.machineReview.findUnique({ where: { organizationId_id: { organizationId, id } }, include });
    if (!row) throw new NotFoundException('Inspection not found');
    return row;
  }
}

const day = (d: string) => new Date(`${d}T00:00:00Z`);

function toDto(r: Row): ReviewDto {
  const of = (r.machine ?? r.vehicle)!;
  return {
    id: r.id,
    code: reviewCode(r.number),
    machineId: r.machineId,
    vehicleId: r.vehicleId,
    tag: r.machine?.code ?? vehicleTag(r.vehicle!),
    name: `${of.make} ${of.model}`,
    customerName: r.vehicle?.customer?.name ?? null,
    hourMeter: r.hourMeter,
    checks: r.checks as unknown as ReviewCheck[],
    remarks: r.remarks,
    verdict: r.verdict,
    reviewedOn: r.reviewedOn?.toISOString().slice(0, 10) ?? null,
    nextDueOn: r.nextDueOn?.toISOString().slice(0, 10) ?? null,
    byName: (r.closedBy ?? r.createdBy).name,
  };
}

@Controller('fleet/reviews')
export class ReviewsController {
  constructor(private readonly reviews: ReviewsService) {}

  @Get()
  @Can(FleetPolicy, 'view')
  list(@Query({ schema: reviewQuerySchema }) query: CreateReviewInput) {
    return this.reviews.list(query);
  }

  @Post()
  @Can(FleetPolicy, 'service')
  create(@Body({ schema: createReviewSchema }) body: CreateReviewInput) {
    return this.reviews.create(body);
  }

  @Get(':id')
  @Can(FleetPolicy, 'view')
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.reviews.get(id);
  }

  @Put(':id')
  @Can(FleetPolicy, 'service')
  save(@Param('id', ParseUUIDPipe) id: string, @Body({ schema: saveReviewSchema }) body: SaveReviewInput) {
    return this.reviews.save(id, body);
  }

  @Post(':id/close')
  @Can(FleetPolicy, 'service')
  @HttpCode(200)
  close(@Param('id', ParseUUIDPipe) id: string, @Body({ schema: closeReviewSchema }) body: CloseReviewInput) {
    return this.reviews.close(id, body);
  }

  @Delete(':id')
  @Can(FleetPolicy, 'service')
  @HttpCode(204)
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.reviews.remove(id);
  }

  @Get(':id/pdf')
  @Can(FleetPolicy, 'view')
  async pdf(@Param('id', ParseUUIDPipe) id: string) {
    const { bytes, filename } = await this.reviews.pdf(id);
    return new StreamableFile(bytes, { type: 'application/pdf', disposition: `inline; filename="${filename}"` });
  }
}
