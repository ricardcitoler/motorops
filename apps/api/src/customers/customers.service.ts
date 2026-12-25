import { Injectable, NotFoundException } from '@nestjs/common';
import { AuthenticationContext } from '@nestjs/authentication';
import { Prisma } from '@motorops/db';
import {
  localeOf,
  type CreateCustomerInput,
  type CustomerDto,
  type Page,
  type ListQuery,
  type UpdateCustomerInput,
} from '@motorops/shared';
import { PrismaService } from '../database/prisma.service.js';
import { orderOf, type SortMap } from '../database/list-query.js';

/** Every query is limited to the session's workshop; never to one sent by the client. */
/** Sortable customer columns (`orden` in the URL). */
const CUSTOMER_SORTS: SortMap<Prisma.CustomerOrderByWithRelationInput> = {
  name: (dir) => [{ name: dir }, { id: 'asc' }],
  taxId: (dir) => [{ taxId: { sort: dir, nulls: 'last' } }, { name: 'asc' }],
  created: (dir) => [{ createdAt: dir }, { id: 'asc' }],
};

/** With the number of vehicles: the web app flags customers who have none yet. */
const include = { _count: { select: { vehicles: true } } } as const satisfies Prisma.CustomerInclude;
type CustomerRow = Prisma.CustomerGetPayload<{ include: typeof include }>;

@Injectable()
export class CustomersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auth: AuthenticationContext,
  ) {}

  private get organizationId() {
    return this.auth.requireUser().organizationId;
  }

  async list(query: ListQuery): Promise<Page<CustomerDto>> {
    const { page, pageSize, q } = query;
    const contains = q ? { contains: q, mode: 'insensitive' as const } : undefined;
    const where = {
      organizationId: this.organizationId,
      ...(contains && {
        OR: [{ name: contains }, { email: contains }, { taxId: contains }, { phone: contains }],
      }),
    };
    const [items, total] = await this.prisma.client.$transaction([
      this.prisma.client.customer.findMany({
        where,
        include,
        orderBy: orderOf(CUSTOMER_SORTS, query, [{ name: 'asc' }, { id: 'asc' }]),
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.client.customer.count({ where }),
    ]);
    return { items: items.map(toDto), total, page, pageSize };
  }

  async get(id: string) {
    return toDto(await this.find(id));
  }

  async create(input: CreateCustomerInput) {
    const customer = await this.prisma.client.customer.create({
      data: { ...input, organizationId: this.organizationId },
      include,
    });
    return toDto(customer);
  }

  async update(id: string, input: UpdateCustomerInput) {
    await this.find(id);
    // The composite where guarantees that only a row of one's own workshop is touched.
    const customer = await this.prisma.client.customer.update({
      where: { organizationId_id: { organizationId: this.organizationId, id } },
      data: input,
      include,
    });
    return toDto(customer);
  }

  /** Only if nothing uses it: the foreign key (Restrict) prevents it and the filter turns it into 409. */
  async remove(id: string) {
    await this.find(id);
    await this.prisma.client.customer.delete({ where: { organizationId_id: { organizationId: this.organizationId, id } } });
  }

  private async find(id: string) {
    const customer = await this.prisma.client.customer.findUnique({
      where: { organizationId_id: { organizationId: this.organizationId, id } },
      include,
    });
    if (!customer) throw new NotFoundException('Customer not found');
    return customer;
  }
}

const toDto = (c: CustomerRow): CustomerDto => ({
  id: c.id,
  name: c.name,
  taxId: c.taxId,
  email: c.email,
  phone: c.phone,
  billingAddress: c.billingAddress,
  preferredChannel: c.preferredChannel,
  locale: localeOf(c.locale),
  vehicleCount: c._count.vehicles,
  createdAt: c.createdAt.toISOString(),
  updatedAt: c.updatedAt.toISOString(),
});
