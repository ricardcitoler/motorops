import { Prisma } from '@motorops/db';
import { can, FINISHED_SHOWN_DAYS, normalizePlate } from '@motorops/shared';
import type { AuthUser } from '../auth/auth-user.js';

/** What the user can see: the whole workshop, or only their assigned work orders (the mechanic). */
export function workOrderScope(user: AuthUser): Prisma.WorkOrderWhereInput {
  return {
    organizationId: user.organizationId,
    ...(!can(user, 'workOrders.viewAll') && { assignments: { some: { employee: { membership: { userId: user.id } } } } }),
  };
}

/** Completed more than FINISHED_SHOWN_DAYS ago and not delivered by anyone. The date is that of their last move to completed. */
export const olderFinished = (now = new Date()): Prisma.WorkOrderWhereInput => ({
  status: 'COMPLETED',
  transitions: { some: { toStatus: 'COMPLETED' }, none: { toStatus: 'COMPLETED', at: { gte: new Date(now.getTime() - FINISHED_SHOWN_DAYS * 86_400_000) } } },
});

/** Search for a work order by its number, plate or serial number, or customer. */
export function workOrderSearch(q: string | undefined): Prisma.WorkOrderWhereInput {
  if (!q) return {};
  const number = Number(q.replace(/^OT-?/i, ''));
  return {
    OR: [
      { vehicle: { OR: [{ plate: { contains: normalizePlate(q) } }, { vin: { contains: q.toUpperCase() } }] } },
      { customer: { name: { contains: q, mode: 'insensitive' } } },
      ...(Number.isInteger(number) && number > 0 && number <= 2_147_483_647 ? [{ number }] : []),
    ],
  };
}

/** `workOrderScope` in SQL, for a query whose orders table is `t` (`organizationId` is added by whoever writes it). */
export const workOrderScopeSql = (user: AuthUser) =>
  can(user, 'workOrders.viewAll')
    ? undefined
    : Prisma.sql`EXISTS (SELECT 1 FROM "Assignment" a
        JOIN "Employee" ae ON ae."organizationId" = a."organizationId" AND ae.id = a."employeeId"
        JOIN "Membership" am ON am."organizationId" = ae."organizationId" AND am.id = ae."membershipId"
        WHERE a."organizationId" = t."organizationId" AND a."workOrderId" = t.id AND am."userId" = ${user.id}::uuid)`;
