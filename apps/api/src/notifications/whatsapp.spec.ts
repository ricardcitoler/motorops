import { createHmac } from 'node:crypto';
import { statusUpdates, validSignature } from './whatsapp.js';

describe('WhatsApp webhook', () => {
  it('the signature is the HMAC of the raw body', () => {
    const raw = Buffer.from('{"a":1}');
    const good = `sha256=${createHmac('sha256', 's').update(raw).digest('hex')}`;
    expect(validSignature(raw, good, 's')).toBe(true);
    expect(validSignature(Buffer.from('{"a":2}'), good, 's')).toBe(false);
    expect(validSignature(raw, good, 'otro')).toBe(false);
    expect(validSignature(raw, undefined, 's')).toBe(false);
    expect(validSignature(raw, 'sha256=', 's')).toBe(false);
  });

  it('takes the statuses from a grouped notification and ignores what it does not know', () => {
    const body = {
      entry: [
        { changes: [{ value: { statuses: [{ id: 'm1', status: 'delivered', timestamp: '1800000000' }, { id: 'm2', status: 'failed', errors: [{ code: 131026, title: 'Message undeliverable' }] }, { id: 'm3', status: 'nuevo' }] } }] },
        { changes: [{ value: { messages: [{ id: 'x' }] } }, null] },
      ],
    };
    expect(statusUpdates(body)).toMatchObject([
      { id: 'm1', status: 'DELIVERED', at: new Date(1_800_000_000_000), error: null },
      { id: 'm2', status: 'FAILED', error: 'WhatsApp 131026: Message undeliverable' },
    ]);
    for (const odd of [null, undefined, [], 'x', { entry: {} }, { entry: [1, { changes: 'x' }] }]) expect(statusUpdates(odd)).toEqual([]);
  });
});
