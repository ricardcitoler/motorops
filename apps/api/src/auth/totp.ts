import { createHash, createHmac, randomBytes } from 'node:crypto';

/** Time-based one-time codes (RFC 6238, SHA-1, 6 digits, 30 s): what every authenticator app understands. */
const STEP_SECONDS = 30;
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function base32(bytes: Buffer) {
  let bits = '';
  for (const b of bytes) bits += b.toString(2).padStart(8, '0');
  return bits.match(/.{1,5}/g)!.map((g) => ALPHABET[parseInt(g.padEnd(5, '0'), 2)]).join('');
}

export function fromBase32(text: string) {
  const bits = [...text].map((c) => ALPHABET.indexOf(c).toString(2).padStart(5, '0')).join('');
  return Buffer.from(bits.match(/.{8}/g)!.map((b) => parseInt(b, 2)));
}

export const stepAt = (ms: number) => Math.floor(ms / 1000 / STEP_SECONDS);

export function totp(secret: string, step: number) {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const mac = createHmac('sha1', fromBase32(secret)).update(counter).digest();
  const offset = mac[mac.length - 1] & 15;
  return String((mac.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).padStart(6, '0');
}

/** The step the code belongs to, or null. It allows one step of clock drift; those already used (up to `lastStep`) are not valid again. */
export function matchTotp(secret: string, code: string, nowMs: number, lastStep: number) {
  const current = stepAt(nowMs);
  return [current, current - 1, current + 1].find((s) => s > lastStep && totp(secret, s) === code) ?? null;
}

export const newSecret = () => base32(randomBytes(20));

/** 80 random bits: storing their SHA-256 is enough. */
export const newRecoveryCode = () => base32(randomBytes(10));
export const hashRecoveryCode = (code: string) => createHash('sha256').update(code).digest('hex');
