import type { Prisma, PrismaClient } from '@motorops/db';
import { CLOCK_OUT_GRACE, holdersOf, type StaffNoticeKind } from '@motorops/shared';

/** How long clocking out is awaited: an hour after that clock-in's shift or, without a shift, ten hours after clocking in. */
export function clockOutDue(clockIn: Date, shifts: { startAt: Date; endAt: Date }[]) {
  const ends = shifts.filter((s) => s.endAt > clockIn && s.startAt.getTime() < clockIn.getTime() + CLOCK_OUT_GRACE.withoutShiftMs).map((s) => s.endAt.getTime());
  return new Date(ends.length ? Math.max(...ends) + CLOCK_OUT_GRACE.afterShiftMs : clockIn.getTime() + CLOCK_OUT_GRACE.withoutShiftMs);
}

/**
 * Reports clock-ins still open when it was time to leave: first to the person and, if two hours later it is still the same,
 * to whoever can correct it. Once per clock-in (dedupeKey) and only the types the workshop has turned on.
 * It closes nothing: only a person knows the leaving time.
 */
export async function noticeMissingClockOuts(prisma: PrismaClient, now = new Date()) {
  const open = await prisma.attendance.findMany({
    where: { clockOut: null, clockIn: { lt: new Date(now.getTime() - CLOCK_OUT_GRACE.afterShiftMs) } },
    select: { id: true, organizationId: true, clockIn: true, employee: { select: { id: true, name: true, membershipId: true } }, organization: { select: { timezone: true, staffNoticeMutes: { select: { kind: true } } } } },
  });
  let created = 0;
  for (const { id, organizationId, clockIn, employee, organization } of open) {
    const shifts = await prisma.shift.findMany({ where: { organizationId, employeeId: employee.id, endAt: { gt: clockIn }, startAt: { lt: new Date(clockIn.getTime() + CLOCK_OUT_GRACE.withoutShiftMs) } }, select: { startAt: true, endAt: true } });
    const due = clockOutDue(clockIn, shifts).getTime();
    const on = (kind: StaffNoticeKind) => !organization.staffNoticeMutes.some((m) => m.kind === kind);
    const tag = new Intl.DateTimeFormat('es-ES', { timeZone: organization.timezone, day: 'numeric', month: 'numeric', hour: 'numeric', minute: '2-digit' }).format(clockIn);
    const rows: Prisma.StaffNoticeCreateManyInput[] = [];
    const add = async (kind: StaffNoticeKind, where: Prisma.MembershipWhereInput) => {
      const people = await prisma.membership.findMany({ where: { ...where, organizationId, active: true }, select: { id: true } });
      rows.push(...people.map((p) => ({ organizationId, membershipId: p.id, kind, data: { tag, who: employee.name }, dedupeKey: `${kind}:${id}`, createdAt: now })));
    };
    if (now.getTime() >= due && employee.membershipId && on('CLOCK_OUT_MISSING')) await add('CLOCK_OUT_MISSING', { id: employee.membershipId });
    if (now.getTime() >= due + CLOCK_OUT_GRACE.teamDelayMs && on('CLOCK_OUT_MISSING_TEAM')) {
      await add('CLOCK_OUT_MISSING_TEAM', { OR: holdersOf('time.correct'), ...(employee.membershipId && { id: { not: employee.membershipId } }) });
    }
    if (rows.length) created += (await prisma.staffNotice.createMany({ data: rows, skipDuplicates: true })).count;
  }
  return created;
}
