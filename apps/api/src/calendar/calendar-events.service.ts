import { Injectable, NotFoundException } from '@nestjs/common';
import { AuthenticationContext } from '@nestjs/authentication';
import type { Prisma } from '@motorops/db';
import type { AppointmentQuery, CalendarEventDto, CreateCalendarEventInput, UpdateCalendarEventInput } from '@motorops/shared';
import { PrismaService } from '../database/prisma.service.js';

const include = { createdBy: { select: { name: true } } } as const satisfies Prisma.CalendarEventInclude;

const minutesBetween = (e: { startAt: Date; endAt: Date }) => Math.round((e.endAt.getTime() - e.startAt.getTime()) / 60_000);
const endOf = (start: Date, minutes: number) => new Date(start.getTime() + minutes * 60_000);

/** Calendar events added by hand. Start and end are stored; the form works with the duration. */
@Injectable()
export class CalendarEventsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auth: AuthenticationContext,
  ) {}

  private get organizationId() {
    return this.auth.requireUser().organizationId;
  }

  async list({ from, to }: AppointmentQuery) {
    const items = await this.prisma.client.calendarEvent.findMany({
      where: { organizationId: this.organizationId, startAt: { lt: new Date(to) }, endAt: { gt: new Date(from) } },
      include,
      orderBy: [{ startAt: 'asc' }, { id: 'asc' }],
      take: 500,
    });
    return items.map(toDto);
  }

  async create({ durationMinutes, startAt, ...input }: CreateCalendarEventInput) {
    const { id: createdByUserId, organizationId } = this.auth.requireUser();
    const start = new Date(startAt);
    return toDto(
      await this.prisma.client.calendarEvent.create({
        data: { ...input, startAt: start, endAt: endOf(start, durationMinutes), organizationId, createdByUserId },
        include,
      }),
    );
  }

  async update(id: string, { durationMinutes, startAt, ...input }: UpdateCalendarEventInput) {
    const current = await this.find(id);
    // When only the start moves, the duration is kept.
    const start = startAt ? new Date(startAt) : current.startAt;
    return toDto(
      await this.prisma.client.calendarEvent.update({
        where: { organizationId_id: { organizationId: this.organizationId, id } },
        data: { ...input, startAt: start, endAt: endOf(start, durationMinutes ?? minutesBetween(current)) },
        include,
      }),
    );
  }

  async remove(id: string) {
    await this.find(id);
    await this.prisma.client.calendarEvent.delete({ where: { organizationId_id: { organizationId: this.organizationId, id } } });
  }

  private async find(id: string) {
    const event = await this.prisma.client.calendarEvent.findUnique({ where: { organizationId_id: { organizationId: this.organizationId, id } } });
    if (!event) throw new NotFoundException('Event not found');
    return event;
  }
}

const toDto = (e: Prisma.CalendarEventGetPayload<{ include: typeof include }>): CalendarEventDto => ({
  id: e.id,
  title: e.title,
  startAt: e.startAt.toISOString(),
  endAt: e.endAt.toISOString(),
  durationMinutes: minutesBetween(e),
  location: e.location,
  description: e.description,
  googleSync: e.googleSync,
  createdByName: e.createdBy.name,
});
