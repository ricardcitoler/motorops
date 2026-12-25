import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'node:crypto';

/**
 * Encryption of secrets stored in the database (AES-256-GCM). The key is derived from a server credential:
 * for Google's tokens, from GOOGLE_CLIENT_SECRET, because changing it invalidates those tokens anyway.
 */
const key = (secret: string) => Buffer.from(hkdfSync('sha256', secret, '', 'motorops:secret:v1', 32));

export function encryptSecret(plain: string, secret: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key(secret), iv);
  const data = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), data]).toString('base64');
}

/** Throws if the text was altered or the key is another one. */
export function decryptSecret(encrypted: string, secret: string): string {
  const raw = Buffer.from(encrypted, 'base64');
  const decipher = createDecipheriv('aes-256-gcm', key(secret), raw.subarray(0, 12), { authTagLength: 16 });
  decipher.setAuthTag(raw.subarray(12, 28));
  return Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString('utf8');
}
