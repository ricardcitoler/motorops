import { createHash } from 'node:crypto';
import { decryptSecret, type PrismaClient } from '@motorops/db';
import { permissionsOf, workOrderCode, vehicleTag } from '@motorops/shared';

const EVENTS = 'https://www.googleapis.com/calendar/v3/calendars/primary/events';
const DAY = 86_400_000;
/** What runs from yesterday to three months from now is copied; anything further gets in as it approaches. */
const AHEAD = 90 * DAY;

type Fetch = typeof fetch;
type Moment = { dateTime: string } | { date: string };
export interface GoogleEvent {
  summary: string;
  description?: string;
  location?: string;
  start: Moment;
  end: Moment;
}
export interface Desired {
  sourceId: string;
  endAt: Date;
  event: GoogleEvent;
}

const day = (d: Date) => d.toISOString().slice(0, 10);
export const hashOf = (event: GoogleEvent) => createHash('sha256').update(JSON.stringify(event)).digest('hex');

/** What has to be written and what deleted for Google to match the workshop. What is past stays there as history. */
export function plan(desired: Desired[], items: { sourceId: string; hash: string; endAt: Date }[], now: Date) {
  const known = new Map(items.map((i) => [i.sourceId, i.hash]));
  const wanted = new Set(desired.map((d) => d.sourceId));
  const gone = items.filter((i) => !wanted.has(i.sourceId));
  return {
    put: desired.filter((d) => known.get(d.sourceId) !== hashOf(d.event)),
    remove: gone.filter((i) => i.endAt > now).map((i) => i.sourceId),
    forget: gone.filter((i) => i.endAt <= now).map((i) => i.sourceId),
  };
}

/** The permission is no longer valid: only the user can fix it, by linking again. */
class Reauth extends Error {}

export class GoogleClient {
  private token?: string;

  constructor(
    private readonly refreshToken: string,
    private readonly credentials: { clientId: string; clientSecret: string },
    private readonly http: Fetch = fetch,
  ) {}

  private async accessToken() {
    if (this.token) return this.token;
    const res = await this.http('https://oauth2.googleapis.com/token', {
      method: 'POST',
      body: new URLSearchParams({
        client_id: this.credentials.clientId,
        client_secret: this.credentials.clientSecret,
        refresh_token: this.refreshToken,
        grant_type: 'refresh_token',
      }),
      signal: AbortSignal.timeout(15_000),
    });
    const body = (await res.json().catch(() => ({}))) as { access_token?: string; error?: string };
    if (body.error === 'invalid_grant') throw new Reauth('REAUTH');
    if (!res.ok || !body.access_token) throw new Error(`Google token ${res.status}`);
    return (this.token = body.access_token);
  }

  private async call(method: string, url: string, body?: unknown) {
    return this.http(url, {
      method,
      headers: { authorization: `Bearer ${await this.accessToken()}`, ...(body ? { 'content-type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(15_000),
    });
  }

  /** The event's id is ours without hyphens: repeating the write never duplicates it. */
  async put(sourceId: string, event: GoogleEvent) {
    const id = sourceId.replaceAll('-', '');
    // confirmed: recovers the event if it was deleted in Google.
    const body = { ...event, id, status: 'confirmed' };
    let res = await this.call('PUT', `${EVENTS}/${id}`, body);
    if (res.status === 404) res = await this.call('POST', EVENTS, body);
    if (!res.ok) throw new Error(`Google events ${res.status}`);
  }

  async remove(sourceId: string) {
    const res = await this.call('DELETE', `${EVENTS}/${sourceId.replaceAll('-', '')}`);
    // 404 and 410: the user already deleted it by hand.
    if (!res.ok && res.status !== 404 && res.status !== 410) throw new Error(`Google events ${res.status}`);
  }

  async revoke() {
    await this.http('https://oauth2.googleapis.com/revoke', { method: 'POST', body: new URLSearchParams({ token: this.refreshToken }), signal: AbortSignal.timeout(15_000) });
  }
}

type Link = { organizationId: string; syncAppointments: boolean; syncEvents: boolean; syncMaintenance: boolean };

/** What that user wants and can see. Without the customer's phone or email: just enough to recognise the appointment leaves the workshop. */
async function desiredFor(db: PrismaClient, link: Link, canSeeFleet: boolean, now: Date): Promise<Desired[]> {
  const { organizationId } = link;
  const range = { startAt: { lt: new Date(now.getTime() + AHEAD) }, endAt: { gt: new Date(now.getTime() - DAY) } };
  const [appointments, events, services] = await Promise.all([
    link.syncAppointments
      ? db.appointment.findMany({
          where: { organizationId, googleSync: true, status: { in: ['SCHEDULED', 'ARRIVED'] }, ...range },
          include: { vehicle: { select: { plate: true, vin: true, make: true, model: true } }, customer: { select: { name: true } }, workOrder: { select: { number: true } } },
        })
      : [],
    link.syncEvents ? db.calendarEvent.findMany({ where: { organizationId, googleSync: true, ...range } }) : [],
    link.syncMaintenance && canSeeFleet
      ? db.machineIntervention.findMany({
          where: { organizationId, status: { in: ['PLANNED', 'IN_PROGRESS'] }, plannedFor: { gt: new Date(now.getTime() - DAY), lt: new Date(now.getTime() + AHEAD) } },
          include: { machine: { select: { code: true, make: true, model: true } } },
        })
      : [],
  ]);
  const timed = (e: { startAt: Date; endAt: Date }) => ({ start: { dateTime: e.startAt.toISOString() }, end: { dateTime: e.endAt.toISOString() } });
  return [
    ...appointments.map((a) => ({
      sourceId: a.id,
      endAt: a.endAt,
      event: {
        summary: `${vehicleTag(a.vehicle)} · ${a.reason}`,
        description: [`${a.vehicle.make} ${a.vehicle.model}`, a.customer.name, a.workOrder && workOrderCode(a.workOrder.number), a.description].filter(Boolean).join('\n'),
        ...timed(a),
      },
    })),
    ...events.map((e) => ({
      sourceId: e.id,
      endAt: e.endAt,
      event: { summary: e.title, description: e.description ?? undefined, location: e.location ?? undefined, ...timed(e) },
    })),
    ...services.map((s) => {
      const end = new Date(s.plannedFor!.getTime() + DAY);
      return {
        sourceId: s.id,
        endAt: end,
        // All day: Google puts the end on the following day.
        event: { summary: `${s.machine.code} · ${s.fault}`, description: `${s.machine.make} ${s.machine.model}`, start: { date: day(s.plannedFor!) }, end: { date: day(end) } },
      };
    }),
  ];
}

/**
 * Leaves each linked calendar as the workshop is. It compares by fingerprint, so without changes it does not call Google.
 * ponytail: a single worker and a full pass each time; with many workshops, a queue per link.
 */
export async function syncGoogleCalendars(db: PrismaClient, credentials: { clientId: string; clientSecret: string }, http: Fetch = fetch, now = new Date()) {
  const links = await db.googleCalendarLink.findMany({
    where: { OR: [{ lastError: null }, { lastError: { not: 'REAUTH' } }, { disconnectedAt: { not: null } }] },
    include: { items: true, user: { select: { active: true, memberships: { select: { organizationId: true, role: true, customRole: { select: { permissions: true } }, active: true } } } } },
  });
  for (const link of links) {
    try {
      const member = link.user.memberships.find((m) => m.organizationId === link.organizationId);
      const allowed = link.user.active && !!member?.active && permissionsOf(member).includes('appointments.view');
      // Unlinked, deactivated or without permission: everything is removed.
      const leaving = !!link.disconnectedAt || !allowed;
      const google = new GoogleClient(decryptSecret(link.refreshToken, credentials.clientSecret), credentials, http);
      const desired = leaving ? [] : await desiredFor(db, link, permissionsOf(member!).includes('fleet.view'), now);
      const { put, remove, forget } = plan(desired, link.items, now);
      for (const { sourceId, endAt, event } of put) {
        await google.put(sourceId, event);
        const data = { hash: hashOf(event), endAt };
        await db.googleCalendarItem.upsert({ where: { linkId_sourceId: { linkId: link.id, sourceId } }, create: { linkId: link.id, sourceId, ...data }, update: data });
      }
      for (const sourceId of remove) {
        await google.remove(sourceId);
        await db.googleCalendarItem.deleteMany({ where: { linkId: link.id, sourceId } });
      }
      if (forget.length) await db.googleCalendarItem.deleteMany({ where: { linkId: link.id, sourceId: { in: forget } } });
      if (leaving) {
        await google.revoke();
        // If they linked again in the meantime, disconnectedAt is already null and the row stays.
        await db.googleCalendarLink.deleteMany({ where: { id: link.id, refreshToken: link.refreshToken } });
      } else if (put.length || remove.length || link.lastError || !link.lastSyncAt) {
        await db.googleCalendarLink.updateMany({ where: { id: link.id, refreshToken: link.refreshToken }, data: { lastSyncAt: now, lastError: null } });
      }
    } catch (error) {
      const reauth = error instanceof Reauth;
      if (reauth && link.disconnectedAt) {
        // Google no longer lets us in: there is no way to delete what was copied, but there is to forget the account.
        await db.googleCalendarLink.deleteMany({ where: { id: link.id, refreshToken: link.refreshToken } });
        continue;
      }
      const message = error instanceof Error ? error.message : String(error);
      console.warn(`[worker] google ${link.id}: ${message}`);
      await db.googleCalendarLink.updateMany({ where: { id: link.id, refreshToken: link.refreshToken }, data: { lastError: reauth ? 'REAUTH' : message.slice(0, 300) } });
    }
  }
}
