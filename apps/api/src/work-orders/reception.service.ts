import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { AuthenticationContext } from '@nestjs/authentication';
import type { Prisma } from '@motorops/db';
import { can, type ReceptionInput } from '@motorops/shared';
import { PrismaService } from '../database/prisma.service.js';
import { WorkOrdersService } from './work-orders.service.js';

/** Front desk: customer, vehicle and order in a single transaction, so that nothing is left half done. */
@Injectable()
export class ReceptionService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auth: AuthenticationContext,
    private readonly workOrders: WorkOrdersService,
  ) {}

  async receive({ vehicleId, vehicle, customerId, customer, ...order }: ReceptionInput) {
    const user = this.auth.requireUser();
    const { organizationId } = user;
    const id = await this.prisma.client.$transaction(async (tx) => {
      if (vehicle) {
        if (!can(user, 'vehicles.manage')) throw new ForbiddenException('Your role cannot add vehicles');
        const owner = await this.owner(tx, customerId, customer);
        // If the plate or serial number already exists, the database prevents it and a 409 says so.
        const created = await tx.vehicle.create({ data: { ...vehicle, organizationId, customerId: owner } });
        return this.workOrders.open(tx, { ...order, vehicleId: created.id });
      }
      const known = await tx.vehicle.findUnique({ where: { organizationId_id: { organizationId, id: vehicleId! } } });
      if (!known) throw new NotFoundException('Vehicle not found');
      if (known.customerId) {
        // Changing the owner is done from the vehicle's page, not in passing when receiving it.
        if (customer || (customerId && customerId !== known.customerId)) throw new ConflictException('That vehicle already has another customer: change it in its record first');
      } else {
        if (!can(user, 'vehicles.manage')) throw new ForbiddenException('Your role cannot set a vehicle\'s customer');
        if (!customerId && !customer) throw new ConflictException('That vehicle has no customer yet: choose one or add a new one');
        const owner = await this.owner(tx, customerId, customer);
        const { count } = await tx.vehicle.updateMany({ where: { organizationId, id: known.id, customerId: null }, data: { customerId: owner } });
        if (!count) throw new ConflictException('Someone else has just set a customer for that vehicle: look it up again');
      }
      return this.workOrders.open(tx, { ...order, vehicleId: known.id });
    });
    return this.workOrders.get(id);
  }

  private async owner(tx: Prisma.TransactionClient, customerId: ReceptionInput['customerId'], customer: ReceptionInput['customer']) {
    const user = this.auth.requireUser();
    const { organizationId } = user;
    if (customer) {
      if (!can(user, 'customers.manage')) throw new ForbiddenException('Your role cannot add customers: choose an existing one');
      return (await tx.customer.create({ data: { ...customer, organizationId }, select: { id: true } })).id;
    }
    const found = await tx.customer.findUnique({ where: { organizationId_id: { organizationId, id: customerId! } }, select: { id: true } });
    if (!found) throw new NotFoundException('Customer not found');
    return found.id;
  }
}
