import { createHmac, timingSafeEqual } from 'node:crypto';
import { BadGatewayException, BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { AuthenticationContext } from '@nestjs/authentication';
import { encryptSecret } from '@motorops/db';
import type { GoogleCalendarDto, UpdateGoogleCalendarInput } from '@motorops/shared';
import { PrismaService } from '../database/prisma.service.js';

const SCOPES = ['openid', 'email', 'https://www.googleapis.com/auth/calendar.events'];
const STATE_TTL = 10 * 60_000;

/**
 * OAuth linking of each user's Google Calendar. Only the permission (encrypted token) and what gets
 * copied are stored here; apps/worker is what writes to Google. See docs/adr/0012.
 */
@Injectable()
export class GoogleCalendarService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auth: AuthenticationContext,
  ) {}

  private get key() {
    const { id: userId, organizationId } = this.auth.requireUser();
    return { organizationId, userId };
  }

  private config() {
    const { GOOGLE_CLIENT_ID: clientId, GOOGLE_CLIENT_SECRET: clientSecret } = process.env;
    if (!clientId || !clientSecret) return null;
    // It goes through the web app (/api/v1 rewrite), which is where the session cookie lives.
    return { clientId, clientSecret, redirectUri: `${process.env.WEB_ORIGIN ?? 'http://localhost:3000'}/api/v1/google-calendar/callback` };
  }

  private requireConfig() {
    const config = this.config();
    if (!config) throw new ConflictException('Google Calendar is not set up on the server');
    return config;
  }

  async get(): Promise<GoogleCalendarDto> {
    const link = await this.prisma.client.googleCalendarLink.findUnique({ where: { organizationId_userId: this.key } });
    return {
      configured: !!this.config(),
      link:
        link && !link.disconnectedAt
          ? {
              email: link.googleEmail,
              syncAppointments: link.syncAppointments,
              syncEvents: link.syncEvents,
              syncMaintenance: link.syncMaintenance,
              lastSyncAt: link.lastSyncAt?.toISOString() ?? null,
              error: link.lastError === null ? null : link.lastError === 'REAUTH' ? 'REAUTH' : 'FAILED',
            }
          : null,
    };
  }

  /** Google's permission page. `prompt=consent` so that it always returns a refresh token. */
  connectUrl() {
    const { clientId, clientSecret, redirectUri } = this.requireConfig();
    const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
    url.search = new URLSearchParams({
      client_id: clientId,
      redirect_uri: redirectUri,
      response_type: 'code',
      scope: SCOPES.join(' '),
      access_type: 'offline',
      prompt: 'consent',
      state: this.sign(clientSecret, Date.now() + STATE_TTL),
    }).toString();
    return url.toString();
  }

  /** Return from Google: exchanges the code for the token and stores it encrypted. */
  async connect(code: string, state: string) {
    const { clientId, clientSecret, redirectUri } = this.requireConfig();
    if (!this.validState(clientSecret, state)) throw new BadRequestException('The link has expired: start again');
    const res = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      body: new URLSearchParams({ code, client_id: clientId, client_secret: clientSecret, redirect_uri: redirectUri, grant_type: 'authorization_code' }),
      signal: AbortSignal.timeout(15_000),
    });
    const token = (await res.json().catch(() => ({}))) as { refresh_token?: string; id_token?: string; scope?: string };
    if (!res.ok || !token.refresh_token) throw new BadGatewayException('Google has not given permission');
    // The calendar can be unticked on Google's screen: without it there is nothing to link.
    if (!token.scope?.split(' ').includes(SCOPES[2])) throw new BadRequestException('The calendar permission is missing');
    const googleEmail = emailOf(token.id_token);
    const data = { googleEmail, refreshToken: encryptSecret(token.refresh_token, clientSecret), disconnectedAt: null, lastError: null, lastSyncAt: null };
    await this.prisma.client.$transaction(async (tx) => {
      const previous = await tx.googleCalendarLink.findUnique({ where: { organizationId_userId: this.key } });
      const link = await tx.googleCalendarLink.upsert({ where: { organizationId_userId: this.key }, create: { ...this.key, ...data }, update: data });
      // Another Google account: what is recorded as copied is in the previous one.
      if (previous && previous.googleEmail !== googleEmail) await tx.googleCalendarItem.deleteMany({ where: { linkId: link.id } });
    });
  }

  async update(input: UpdateGoogleCalendarInput) {
    const changed = await this.prisma.client.googleCalendarLink.updateMany({ where: { ...this.key, disconnectedAt: null }, data: input });
    if (!changed.count) throw new NotFoundException('You have no Google Calendar linked');
    return this.get();
  }

  /** Marks it; the worker deletes from Google what it copied, revokes the permission and removes the row. */
  async disconnect() {
    await this.prisma.client.googleCalendarLink.updateMany({ where: this.key, data: { disconnectedAt: new Date() } });
  }

  // The state is signed and tied to the session's user and workshop: nobody can make someone else link another person's account.
  private sign(secret: string, expires: number) {
    const { organizationId, userId } = this.key;
    return `${expires}.${createHmac('sha256', secret).update(`google-calendar|${organizationId}|${userId}|${expires}`).digest('base64url')}`;
  }

  private validState(secret: string, state: string) {
    const expires = Number(state.split('.')[0]);
    if (!(expires > Date.now())) return false;
    const expected = Buffer.from(this.sign(secret, expires));
    const actual = Buffer.from(state);
    return actual.length === expected.length && timingSafeEqual(actual, expected);
  }
}

/** Email from the id_token. It comes straight from Google over TLS, so there is no need to check its signature. */
function emailOf(idToken?: string) {
  try {
    const { email } = JSON.parse(Buffer.from(idToken!.split('.')[1], 'base64url').toString()) as { email?: unknown };
    return typeof email === 'string' ? email : null;
  } catch {
    return null;
  }
}
