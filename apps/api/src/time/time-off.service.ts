import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { AuthenticationContext } from '@nestjs/authentication';
import type { Prisma } from '@motorops/db';
import {
  can,
  eachDay,
  nationalHolidays,
  type AbsenceDto,
  type CreateAbsenceInput,
  type CreateHolidayInput,
  type NationalHolidaysInput,
  type RejectAbsenceInput,
  type TimeOffDto,
  type TimeOffQuery,
} from '@motorops/shared';
import { PrismaService } from '../database/prisma.service.js';
import { notifyStaff } from '../staff-notices/notify-staff.js';

const isoDay = (d: Date) => d.toISOString().slice(0, 10);
const include = { employee: { select: { name: true, membership: { select: { userId: true } } } } } as const satisfies Prisma.AbsenceInclude;
type Row = Prisma.AbsenceGetPayload<{ include: typeof include }>;

/** Holidays, absences and the workshop's closing days (docs/adr/0073). */
@Injectable()
export class TimeOffService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auth: AuthenticationContext,
  ) {}

  private get user() {
    return this.auth.requireUser();
  }

  /**
   * The whole workshop sees public holidays. Absences, in full for whoever sees everyone's times; whoever runs the calendar only
   * knows who is away, without the reason; and everyone sees their own.
   */
  async list({ from, to }: TimeOffQuery): Promise<TimeOffDto> {
    const { organizationId, id: userId } = this.user;
    const all = can(this.user, 'time.viewAll');
    const mine = { employee: { membership: { userId } } };
    const [holidays, absences] = await Promise.all([
      this.prisma.client.holiday.findMany({ where: { organizationId, date: { gte: new Date(from), lte: new Date(to) } }, orderBy: { date: 'asc' } }),
      this.prisma.client.absence.findMany({
        where: {
          organizationId,
          startDate: { lte: new Date(to) },
          endDate: { gte: new Date(from) },
          ...(!all && { OR: [mine, ...(can(this.user, 'appointments.view') ? [{ status: 'APPROVED' as const }] : [])] }),
        },
        include,
        orderBy: [{ startDate: 'asc' }, { id: 'asc' }],
      }),
    ]);
    return { holidays: holidays.map((h) => ({ id: h.id, date: isoDay(h.date), name: h.name })), absences: absences.map((a) => this.toDto(a, all)) };
  }

  private toDto(a: Row, all: boolean): AbsenceDto {
    const mine = a.employee.membership?.userId === this.user.id;
    const full = all || mine;
    return {
      id: a.id,
      employeeId: a.employeeId,
      employeeName: a.employee.name,
      kind: full ? a.kind : null,
      status: a.status,
      startDate: isoDay(a.startDate),
      endDate: isoDay(a.endDate),
      note: full ? a.note : null,
      decisionNote: full ? a.decisionNote : null,
      mine,
    };
  }

  // Closing days

  /** A day that was already there keeps the name it had. */
  async addHolidays({ date, until, name }: CreateHolidayInput) {
    return this.insertHolidays(eachDay(date, until || date).map((d) => ({ date: d, name })));
  }

  async addNational({ year }: NationalHolidaysInput) {
    return this.insertHolidays(nationalHolidays(year));
  }

  private async insertHolidays(days: { date: string; name: string }[]) {
    const { organizationId } = this.user;
    const { count } = await this.prisma.client.holiday.createMany({ data: days.map((d) => ({ organizationId, name: d.name, date: new Date(d.date) })), skipDuplicates: true });
    return { added: count };
  }

  async removeHoliday(id: string) {
    const { count } = await this.prisma.client.holiday.deleteMany({ where: { organizationId: this.user.organizationId, id } });
    if (!count) throw new NotFoundException('Day not found');
  }

  // Absences

  /** With `employeeId` it is recorded by whoever organises the shifts and is approved (the controller checks the permission); without it, it is one's own request. */
  async createAbsence({ employeeId, startDate, endDate, ...input }: CreateAbsenceInput): Promise<AbsenceDto> {
    const { organizationId, id: userId, name } = this.user;
    const employee = await this.prisma.client.employee.findFirst({ where: { organizationId, active: true, ...(employeeId ? { id: employeeId } : { membership: { userId } }) } });
    if (!employee) throw employeeId ? new NotFoundException('Employee not found') : new ConflictException('Your user has no active employee record in this workshop');
    const row = await this.prisma.client.$transaction(async (tx) => {
      const created = await tx.absence.create({
        data: {
          ...input,
          organizationId,
          employeeId: employee.id,
          startDate: new Date(startDate),
          endDate: new Date(endDate),
          createdByUserId: userId,
          status: employeeId ? 'APPROVED' : 'REQUESTED',
          ...(employeeId && { decidedByUserId: userId, decidedAt: new Date() }),
        },
        include,
      });
      if (employeeId) await this.audit(tx, 'absence.add', created);
      else await notifyStaff(tx, 'ABSENCE_REQUESTED', { organizationId, actor: { id: userId, name }, who: employee.name }, { permission: 'shifts.manage' });
      return created;
    });
    return this.toDto(row, can(this.user, 'time.viewAll'));
  }

  approve(id: string) {
    return this.decide(id, 'APPROVED', null);
  }

  reject(id: string, { note }: RejectAbsenceInput) {
    return this.decide(id, 'REJECTED', note ?? null);
  }

  private async decide(id: string, status: 'APPROVED' | 'REJECTED', decisionNote: string | null) {
    const { organizationId, id: userId } = this.user;
    const row = await this.prisma.client.$transaction(async (tx) => {
      const { count } = await tx.absence.updateMany({ where: { organizationId, id, status: 'REQUESTED' }, data: { status, decisionNote, decidedByUserId: userId, decidedAt: new Date() } });
      const absence = await tx.absence.findUnique({ where: { organizationId_id: { organizationId, id } }, include });
      if (!absence) throw new NotFoundException('Request not found');
      if (!count) throw new ConflictException('That request has already been answered');
      await this.audit(tx, status === 'APPROVED' ? 'absence.approve' : 'absence.reject', absence);
      await notifyStaff(tx, status === 'APPROVED' ? 'ABSENCE_APPROVED' : 'ABSENCE_REJECTED', { organizationId, actor: this.user }, { employeeIds: [absence.employeeId] });
      return absence;
    });
    return this.toDto(row, true);
  }

  /** Whoever organises the shifts can remove any; everyone else, only their own request while nobody has answered it. */
  async removeAbsence(id: string) {
    const { organizationId, id: userId } = this.user;
    const manage = can(this.user, 'shifts.manage');
    await this.prisma.client.$transaction(async (tx) => {
      const absence = await tx.absence.findFirst({ where: { organizationId, id, ...(!manage && { employee: { membership: { userId } } }) }, include });
      if (!absence) throw new NotFoundException('Absence not found');
      const { count } = await tx.absence.deleteMany({ where: { organizationId, id, ...(!manage && { status: 'REQUESTED' }) } });
      if (!count) throw new ConflictException('It has already been answered: ask whoever organises the shifts to remove it');
      if (absence.status !== 'REQUESTED') await this.audit(tx, 'absence.remove', absence);
    });
  }

  private audit(tx: Prisma.TransactionClient, action: string, a: Row) {
    const { organizationId, id: actorUserId } = this.user;
    return tx.auditEvent.create({ data: { organizationId, actorUserId, action, resourceType: 'Absence', resourceId: a.id, after: { employee: a.employee.name, from: isoDay(a.startDate), to: isoDay(a.endDate) } } });
  }
}
