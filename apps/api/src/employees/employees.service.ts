import { Injectable, NotFoundException } from '@nestjs/common';
import { AuthenticationContext } from '@nestjs/authentication';
import { Prisma, type Employee } from '@motorops/db';
import {
  can,
  type CreateEmployeeInput,
  type EmployeeDto,
  type Page,
  type EmployeeQuery,
  type UpdateEmployeeInput,
} from '@motorops/shared';
import { PrismaService } from '../database/prisma.service.js';
import { orderOf, type SortMap } from '../database/list-query.js';

/** Sortable employee columns (`orden` in the URL). */
const EMPLOYEE_SORTS: SortMap<Prisma.EmployeeOrderByWithRelationInput> = {
  code: (dir) => [{ code: dir }],
  name: (dir) => [{ name: dir }, { id: 'asc' }],
  role: (dir) => [{ role: dir }, { name: 'asc' }],
};

@Injectable()
export class EmployeesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auth: AuthenticationContext,
  ) {}

  private get user() {
    return this.auth.requireUser();
  }

  async list(query: EmployeeQuery): Promise<Page<EmployeeDto>> {
    const { page, pageSize, q, active } = query;
    const contains = q ? { contains: q, mode: 'insensitive' as const } : undefined;
    const where = {
      organizationId: this.user.organizationId,
      ...(active !== undefined && { active }),
      ...(contains && { OR: [{ name: contains }, { code: contains }] }),
    };
    const [items, total] = await this.prisma.client.$transaction([
      this.prisma.client.employee.findMany({
        where,
        orderBy: orderOf(EMPLOYEE_SORTS, query, [{ active: 'desc' }, { name: 'asc' }, { id: 'asc' }]),
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.client.employee.count({ where }),
    ]);
    return { items: items.map((e) => this.toDto(e)), total, page, pageSize };
  }

  async get(id: string) {
    return this.toDto(await this.find(id));
  }

  async create(input: CreateEmployeeInput) {
    if (input.membershipId) await this.assertMembership(input.membershipId);
    const employee = await this.prisma.client.employee.create({
      data: { ...input, organizationId: this.user.organizationId },
    });
    return this.toDto(employee);
  }

  /** No deletion: an employee with history is deactivated (active: false). */
  async update(id: string, input: UpdateEmployeeInput) {
    await this.find(id);
    if (input.membershipId) await this.assertMembership(input.membershipId);
    const employee = await this.prisma.client.employee.update({
      where: { organizationId_id: { organizationId: this.user.organizationId, id } },
      data: input,
    });
    return this.toDto(employee);
  }

  private async assertMembership(membershipId: string) {
    const exists = await this.prisma.client.membership.count({
      where: { organizationId: this.user.organizationId, id: membershipId },
    });
    if (!exists) throw new NotFoundException('User not found in this workshop');
  }

  /** Only if nothing uses it: the foreign key (Restrict) prevents it and the filter turns it into 409. */
  async remove(id: string) {
    await this.find(id);
    await this.prisma.client.employee.delete({ where: { organizationId_id: { organizationId: this.user.organizationId, id } } });
  }

  private async find(id: string) {
    const employee = await this.prisma.client.employee.findUnique({
      where: { organizationId_id: { organizationId: this.user.organizationId, id } },
    });
    if (!employee) throw new NotFoundException('Employee not found');
    return employee;
  }

  // The wage cost only leaves the API for roles that can see it.
  private toDto(e: Employee): EmployeeDto {
    return {
      id: e.id,
      code: e.code,
      name: e.name,
      active: e.active,
      membershipId: e.membershipId,
      hourlyCost: can(this.user, 'employees.viewCost') ? e.hourlyCost.toFixed(2) : null,
      createdAt: e.createdAt.toISOString(),
      updatedAt: e.updatedAt.toISOString(),
    };
  }
}
