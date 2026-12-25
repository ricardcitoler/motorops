import type { Prisma } from '@motorops/db';
import { holdersOf, vehicleTag, type Permission, type StaffNoticeKind } from '@motorops/shared';

/** Who receives it: those with a permission, those assigned to the order, or specific employees. */
interface Audience {
  permission?: Permission;
  assigned?: boolean;
  employeeIds?: string[];
}

interface Event {
  organizationId: string;
  /** Whoever did it is not notified of it; null if it was the customer. */
  actor: { id: string; name: string } | null;
  workOrderId?: string;
  /** No order yet: the plate typed by the customer. */
  tag?: string;
  who?: string;
}

/**
 * Leaves a notice for each person in the workshop it concerns, in the transaction of what happened: if it is rolled back, there is no notice.
 * Types the workshop has turned off are not created.
 */
export async function notifyStaff(tx: Prisma.TransactionClient, kind: StaffNoticeKind, { organizationId, actor, workOrderId, tag, who }: Event, to: Audience) {
  if (await tx.staffNoticeMute.count({ where: { organizationId, kind } })) return;
  const anyOf: Prisma.MembershipWhereInput[] = to.permission ? holdersOf(to.permission) : [];
  if (to.assigned) anyOf.push({ employee: { active: true, assignments: { some: { workOrderId } } } });
  if (to.employeeIds) anyOf.push({ employee: { active: true, id: { in: to.employeeIds } } });
  const people = await tx.membership.findMany({
    where: { organizationId, active: true, OR: anyOf, ...(actor && { userId: { not: actor.id } }) },
    select: { id: true },
  });
  if (!people.length) return;
  const order = workOrderId
    ? await tx.workOrder.findUniqueOrThrow({ where: { organizationId_id: { organizationId, id: workOrderId } }, select: { vehicle: { select: { plate: true, vin: true } } } })
    : null;
  const data = { tag: order ? vehicleTag(order.vehicle) : (tag ?? ''), who: who ?? actor?.name ?? null };
  const createdAt = new Date();
  // If they already have the same one unread (two tasks assigned from the same order), the new one takes its place.
  if (workOrderId) await tx.staffNotice.deleteMany({ where: { organizationId, workOrderId, kind, readAt: null, membershipId: { in: people.map((p) => p.id) } } });
  await tx.staffNotice.createMany({ data: people.map((p) => ({ organizationId, membershipId: p.id, kind, workOrderId, data, createdAt })) });
}
