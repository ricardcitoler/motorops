import { Injectable, NotFoundException } from '@nestjs/common';
import { AuthenticationContext } from '@nestjs/authentication';
import type { AgendaEmployeeDto, CreateLiftInput, EmployeeQuery, LiftDto, Page, UpdateLiftInput } from '@motorops/shared';
import { PrismaService } from '../database/prisma.service.js';

const select = { id: true, name: true, active: true } as const;

/** The workshop's lifts and, to share out the calendar, its employees. */
@Injectable()
export class LiftsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auth: AuthenticationContext,
  ) {}

  private get organizationId() {
    return this.auth.requireUser().organizationId;
  }

  async list({ page, pageSize, q, active }: EmployeeQuery): Promise<Page<LiftDto>> {
    const where = { organizationId: this.organizationId, ...(active !== undefined && { active }), ...(q && { name: { contains: q, mode: 'insensitive' as const } }) };
    const [items, total] = await this.prisma.client.$transaction([
      this.prisma.client.lift.findMany({ where, select, orderBy: [{ name: 'asc' }, { id: 'asc' }], skip: (page - 1) * pageSize, take: pageSize }),
      this.prisma.client.lift.count({ where }),
    ]);
    return { items, total, page, pageSize };
  }

  async employees({ page, pageSize, q, active }: EmployeeQuery): Promise<Page<AgendaEmployeeDto>> {
    const contains = { contains: q, mode: 'insensitive' as const };
    const where = { organizationId: this.organizationId, ...(active !== undefined && { active }), ...(q && { OR: [{ name: contains }, { code: contains }] }) };
    const [items, total] = await this.prisma.client.$transaction([
      this.prisma.client.employee.findMany({ where, select: { id: true, code: true, name: true }, orderBy: [{ name: 'asc' }, { id: 'asc' }], skip: (page - 1) * pageSize, take: pageSize }),
      this.prisma.client.employee.count({ where }),
    ]);
    return { items, total, page, pageSize };
  }

  create(input: CreateLiftInput): Promise<LiftDto> {
    return this.prisma.client.lift.create({ data: { ...input, organizationId: this.organizationId }, select });
  }

  async update(id: string, input: UpdateLiftInput): Promise<LiftDto> {
    await this.find(id);
    return this.prisma.client.lift.update({ where: { organizationId_id: { organizationId: this.organizationId, id } }, data: input, select });
  }

  /** Only without appointments (FK Restrict → 409); if it has any, it is taken out of use. */
  async remove(id: string) {
    await this.find(id);
    await this.prisma.client.lift.delete({ where: { organizationId_id: { organizationId: this.organizationId, id } } });
  }

  /** A clear 404 if the chosen lift or employee does not belong to the workshop (the composite FK prevents it anyway). */
  async assertAssignable({ liftId, employeeId }: { liftId?: string | null; employeeId?: string | null }) {
    if (liftId) await this.find(liftId);
    if (employeeId && !(await this.prisma.client.employee.count({ where: { organizationId: this.organizationId, id: employeeId } }))) {
      throw new NotFoundException('Employee not found');
    }
  }

  private async find(id: string) {
    const lift = await this.prisma.client.lift.findUnique({ where: { organizationId_id: { organizationId: this.organizationId, id } } });
    if (!lift) throw new NotFoundException('Lift not found');
    return lift;
  }
}
