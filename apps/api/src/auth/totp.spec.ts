import { base32, fromBase32, matchTotp, newRecoveryCode, stepAt, totp } from './totp.js';

// Secret and results from appendix B of RFC 6238 (SHA-1), with the last six digits.
const secret = base32(Buffer.from('12345678901234567890'));

describe('totp', () => {
  it.each([
    [59, '287082'],
    [1111111109, '081804'],
    [1111111111, '050471'],
    [1234567890, '005924'],
    [2000000000, '279037'],
    [20000000000, '353130'],
  ])('matches the RFC examples (%i)', (seconds, code) => {
    expect(totp(secret, stepAt(seconds * 1000))).toBe(code);
  });

  it('allows one step of drift and does not repeat a used code', () => {
    const now = 1234567890_000;
    const step = stepAt(now);
    for (const d of [-1, 0, 1]) expect(matchTotp(secret, totp(secret, step + d), now, 0)).toBe(step + d);
    for (const d of [-2, 2]) expect(matchTotp(secret, totp(secret, step + d), now, 0)).toBeNull();
    expect(matchTotp(secret, totp(secret, step), now, step)).toBeNull();
    expect(matchTotp(secret, totp(secret, step - 1), now, step)).toBeNull();
  });

  it('base32 round trip, and 16-letter recovery codes', () => {
    expect(fromBase32(secret).toString()).toBe('12345678901234567890');
    expect(newRecoveryCode()).toMatch(/^[A-Z2-7]{16}$/);
  });
});
