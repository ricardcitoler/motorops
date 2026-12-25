import { createHmac, timingSafeEqual } from 'node:crypto';
import type { DeliveryStatus } from '@motorops/shared';

/** The server's Meta credentials (.env). The number id belongs to each workshop. */
export const whatsappConfigured = () => !!process.env.WHATSAPP_TOKEN;

export const safeEqual = (a: string, b: string) => {
  const [x, y] = [Buffer.from(a), Buffer.from(b)];
  return x.length === y.length && timingSafeEqual(x, y);
};

/** Meta's signature: HMAC-SHA256 of the body exactly as it arrived, with the app secret. */
export const validSignature = (raw: Buffer, header: string | undefined, secret: string) =>
  !!header && safeEqual(header, `sha256=${createHmac('sha256', secret).update(raw).digest('hex')}`);

export interface StatusUpdate {
  id: string;
  status: 'SENT' | 'DELIVERED' | 'READ' | 'FAILED';
  at: Date;
  error: string | null;
}

const STATUS: Record<string, StatusUpdate['status']> = { sent: 'SENT', delivered: 'DELIVERED', read: 'READ', failed: 'FAILED' };
/** Statuses from which each change is valid: they arrive repeated and out of order, and an earlier one does not overwrite a later one. */
export const FROM_STATUSES: Record<StatusUpdate['status'], DeliveryStatus[]> = {
  SENT: [],
  DELIVERED: ['SENT'],
  READ: ['SENT', 'DELIVERED'],
  FAILED: ['SENT'],
};

type Json = Record<string, unknown>;
const list = (v: unknown): Json[] => (Array.isArray(v) ? v.filter((x): x is Json => typeof x === 'object' && x !== null) : []);

/** Status changes from a Meta webhook (entry[].changes[].value.statuses[]); everything else, such as messages, is ignored. */
export function statusUpdates(body: unknown): StatusUpdate[] {
  return list((body as Json | null)?.entry)
    .flatMap((e) => list(e.changes))
    .flatMap((c) => list((c.value as Json | undefined)?.statuses))
    .flatMap((s) => {
      const status = STATUS[String(s.status)];
      if (!status || typeof s.id !== 'string') return [];
      const [error] = list(s.errors);
      const seconds = Number(s.timestamp);
      return [{ id: s.id, status, at: seconds > 0 && seconds < 1e11 ? new Date(seconds * 1000) : new Date(), error: error ? `WhatsApp ${String(error.code)}: ${typeof error.title === 'string' ? error.title : ''}`.slice(0, 500) : null }];
    });
}
