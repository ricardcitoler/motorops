import { hashRecoveryCode, stepAt, totp } from '../src/auth/totp.js';
import { createTenantFixture } from './fixtures.js';

const password = 'test-password';

describe('Second factor (e2e)', () => {
  let f: Awaited<ReturnType<typeof createTenantFixture>>;
  const serverKey = process.env.TOTP_SECRET_KEY;
  beforeAll(async () => {
    process.env.TOTP_SECRET_KEY = 'clave-de-prueba-solo-para-los-tests';
    f = await createTenantFixture({ admin: [['A', 'ADMIN']], ana: [['A', 'MECHANIC']], leo: [['A', 'MECHANIC']], eva: [['A', 'MECHANIC']], doble: [['A', 'MECHANIC'], ['B', 'MECHANIC']], jefa: [['A', 'WORKSHOP_MANAGER']] });
  });
  afterAll(async () => {
    process.env.TOTP_SECRET_KEY = serverKey;
    await f.cleanup();
  });

  let ip = 0; // One per attempt: here the account limit in the database is tested, not the IP one.
  const post = (url: string, body: object, cookie = '') => f.http().post(`/api/v1/auth/${url}`).set('Cookie', cookie).set('X-Forwarded-For', `198.51.100.${++ip}`).send(body);
  const enter = (name: string, code?: string, pass = password) => post(code ? 'login/code' : 'login', { email: f.email(name), password: pass, ...(code && { code }) });
  const cookieOf = (res: { headers: Record<string, string> }) => (res.headers['set-cookie'] as unknown as string[])[0].split(';')[0];
  const me = (cookie: string) => f.http().get('/api/v1/me').set('Cookie', cookie);
  const user = (name: string) => f.prisma.user.findUniqueOrThrow({ where: { email: f.email(name) }, include: { twoFactor: true, accountNotices: { orderBy: { createdAt: 'asc' } } } });
  /** As if time had passed: forgets the last code used and the failures. */
  const later = async (name: string) => f.prisma.twoFactor.update({ where: { userId: (await user(name)).id }, data: { lastStep: 0, failures: 0, lockedUntil: null } });
  const now = (secret: string, offset = 0) => totp(secret, stepAt(Date.now()) + offset);

  async function enable(name: string) {
    const old = await f.login(name);
    const { secret, qr } = (await post('two-factor/setup', { password }, old).expect(200)).body;
    expect(qr).toMatch(/^data:image\/png;base64,/);
    const used = now(secret);
    const res = await post('two-factor/enable', { code: used }, old).expect(200);
    return { secret: secret as string, used, codes: res.body.recoveryCodes as string[], cookie: cookieOf(res), old };
  }

  it('is voluntary, asks for the password and changes nothing until a code is checked', async () => {
    const cookie = await f.login('ana');
    expect((await f.http().get('/api/v1/auth/two-factor').set('Cookie', cookie).expect(200)).body).toEqual({ available: true, enabled: false, recoveryCodesLeft: 0 });
    await post('two-factor/setup', { password: 'otra' }, cookie).expect(422);
    await post('two-factor/setup', { password }).expect(401);
    await post('two-factor/setup', { password }, cookie).expect(200);
    await post('two-factor/enable', { code: '000000' }, cookie).expect(422);
    // Half enabled, one still signs in the same way, and the second step is no shortcut.
    await enter('ana').expect(204);
    await enter('ana', '000000').expect(422);
  });

  it('once enabled, there is no signing in without a code, and each code works once', async () => {
    const { secret, used, codes, cookie, old } = await enable('ana');
    expect(codes).toHaveLength(10);
    await me(old).expect(401);
    await me(cookie).expect(200);
    // Neither the secret nor the codes are readable in the database.
    const stored = JSON.stringify((await user('ana')).twoFactor);
    expect(stored).not.toContain(secret);
    expect(stored).not.toContain(codes[0].replaceAll('-', ''));

    const first = await enter('ana').expect(401);
    expect(first.body.code).toBe('TWO_FACTOR_REQUIRED');
    expect(first.headers['set-cookie']).toBeUndefined();
    // With the wrong password it does not reveal that the account has a second factor, in either step.
    expect((await enter('ana', undefined, 'mala').expect(401)).body.code).toBeUndefined();
    const wrongPassword = await enter('ana', now(secret, 1), 'mala').expect(422);
    // The code it was enabled with is already spent.
    const reused = await enter('ana', used).expect(422);
    expect(reused.body).toEqual(wrongPassword.body);

    await later('ana');
    const code = now(secret);
    const both = await Promise.all([enter('ana', code), enter('ana', code)]);
    expect(both.map((r) => r.status).sort((a, b) => a - b)).toEqual([204, 422]);
    await post('two-factor/setup', { password }, cookie).expect(409);
  });

  it('a recovery code works once, is notified and audited', async () => {
    const { codes } = await enable('leo');
    // Lowercase and without hyphens works too.
    await enter('leo', codes[0].toLowerCase().replaceAll('-', ' ')).expect(204);
    await enter('leo', codes[0]).expect(422);
    const leo = await user('leo');
    expect(leo.twoFactor!.recoveryHashes).toHaveLength(9);
    expect(leo.accountNotices.map((n) => n.kind)).toEqual(['TWO_FACTOR_ON', 'RECOVERY_CODE_USED']);
    expect((await f.prisma.auditEvent.findMany({ where: { actorUserId: leo.id }, orderBy: { at: 'asc' } })).map((e) => e.action)).toEqual(['twoFactor.enable', 'twoFactor.recovery']);
  });

  it('after five failures it accepts no codes for a while, wherever they come from, but does accept recovery ones', async () => {
    const { secret, codes } = await enable('eva');
    await later('eva');
    const wrong = now(secret) === '123456' ? '654321' : '123456';
    // At the same time, to check that none escapes the count.
    await Promise.all(Array.from({ length: 5 }, () => enter('eva', wrong).expect(422)));
    await enter('eva', now(secret)).expect(422);
    await enter('eva', codes[1]).expect(204);
    await f.prisma.twoFactor.update({ where: { userId: (await user('eva')).id }, data: { lockedUntil: new Date(Date.now() - 1) } });
    await enter('eva', now(secret)).expect(204);

    // Without the server key it is not skipped: only recovery ones are valid.
    await later('eva');
    const key = process.env.TOTP_SECRET_KEY;
    try {
      delete process.env.TOTP_SECRET_KEY;
      await enter('eva').expect(401);
      await enter('eva', now(secret)).expect(422);
      await enter('eva', codes[2]).expect(204);
    } finally {
      process.env.TOTP_SECRET_KEY = key;
    }
  });

  it('changing or recovering the password does not remove it, and notifies by email', async () => {
    const cookie = cookieOf(await enter('leo', await recover('leo')).expect(204));
    await post('password', { currentPassword: password, newPassword: 'contrasena-nueva-1' }, cookie).expect(204);
    expect((await enter('leo', undefined, 'contrasena-nueva-1').expect(401)).body.code).toBe('TWO_FACTOR_REQUIRED');
    expect((await user('leo')).accountNotices.at(-1)!.kind).toBe('PASSWORD_CHANGED');
  });

  /** Sets a known recovery code. */
  async function recover(name: string) {
    await f.prisma.twoFactor.update({ where: { userId: (await user(name)).id }, data: { recoveryHashes: [hashRecoveryCode('AAAABBBBCCCCDDDD')] } });
    return 'AAAA-BBBB-CCCC-DDDD';
  }

  it('it is removed with the password and a code', async () => {
    await later('ana');
    const cookie = cookieOf(await enter('ana', await recover('ana')).expect(204));
    await post('two-factor/disable', { password: 'mala', code: await recover('ana') }, cookie).expect(422);
    await post('two-factor/disable', { password, code: 'ZZZZ-ZZZZ-ZZZZ-ZZZZ' }, cookie).expect(422);
    await post('two-factor/disable', { password, code: await recover('ana') }, cookie).expect(204);
    await enter('ana').expect(204);
    expect((await user('ana')).accountNotices.at(-1)!.kind).toBe('TWO_FACTOR_OFF');
  });

  it('an administrator removes it for someone locked out, not from an account in several workshops nor their own', async () => {
    const admin = await enable('admin');
    await enable('doble');
    const jefa = await f.login('jefa');
    const remove = (name: string, cookie = admin.cookie) => f.http().delete(`/api/v1/memberships/${f.memberships[name]}/two-factor`).set('Cookie', cookie);
    const listed = async (name: string) => (await f.http().get(`/api/v1/memberships?q=${name}`).set('Cookie', admin.cookie).expect(200)).body.items[0].twoFactor;
    expect(await listed('eva')).toBe(true);
    await remove('eva', jefa).expect(403);
    await remove('eva').expect(204);
    expect(await listed('eva')).toBe(false);
    await enter('eva').expect(204);
    expect((await user('eva')).accountNotices.at(-1)!.kind).toBe('TWO_FACTOR_OFF');
    expect(await f.prisma.auditEvent.count({ where: { organizationId: f.orgs.A, action: 'twoFactor.remove', resourceId: f.memberships.eva } })).toBe(1);
    await remove('doble').expect(409);
    await remove('admin').expect(409);
  });
});
