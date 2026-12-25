import { createHash } from 'node:crypto';
import { createTenantFixture } from './fixtures.js';

describe('Passwords (e2e)', () => {
  let f: Awaited<ReturnType<typeof createTenantFixture>>;
  beforeAll(async () => {
    f = await createTenantFixture({ ana: [['A', 'ADMIN']], leo: [['A', 'MECHANIC']] });
  });
  afterAll(() => f.cleanup());

  const post = (url: string, body: object, cookie = '') => f.http().post(`/api/v1/auth/${url}`).set('Cookie', cookie).send(body);
  const me = (cookie: string) => f.http().get('/api/v1/me').set('Cookie', cookie);

  it("changes one's own and closes the other sessions", async () => {
    const [here, elsewhere] = [await f.login('ana'), await f.login('ana')];
    await post('password', { currentPassword: 'otra-cosa', newPassword: 'contrasena-nueva-1' }, here).expect(422);
    await post('password', { currentPassword: 'test-password', newPassword: 'corta' }, here).expect(400);
    const res = await post('password', { currentPassword: 'test-password', newPassword: 'contrasena-nueva-1' }, here).expect(204);
    await me(res.headers['set-cookie'][0].split(';')[0]).expect(200);
    await me(here).expect(401);
    await me(elsewhere).expect(401);
    await post('login', { email: f.email('ana'), password: 'test-password' }).expect(401);
    await post('login', { email: f.email('ana'), password: 'contrasena-nueva-1' }).expect(204);
  });

  it('recovers a forgotten one with a single-use link', async () => {
    const cookie = await f.login('leo');
    // Whether or not the account exists, the answer is the same.
    await post('forgot-password', { email: f.email('nadie') }).expect(204);
    await post('forgot-password', { email: f.email('leo') }).expect(204);
    await post('forgot-password', { email: f.email('leo') }).expect(204);
    const where = { user: { email: f.email('leo') } };
    const [request, ...rest] = await f.prisma.passwordReset.findMany({ where });
    expect(rest).toHaveLength(0);

    // What the worker does when sending the email.
    const token = 'token-de-prueba-suficientemente-largo';
    const tokenHash = createHash('sha256').update(token).digest('hex');
    await f.prisma.passwordReset.update({ where: { id: request.id }, data: { tokenHash, expiresAt: new Date(Date.now() - 1000) } });
    await post('reset-password', { token, newPassword: 'contrasena-nueva-2' }).expect(422);
    await f.prisma.passwordReset.update({ where: { id: request.id }, data: { expiresAt: new Date(Date.now() + 60_000) } });
    const both = await Promise.all([post('reset-password', { token, newPassword: 'contrasena-nueva-2' }), post('reset-password', { token, newPassword: 'contrasena-nueva-2' })]);
    expect(both.map((r) => r.status).sort((a, b) => a - b)).toEqual([204, 422]);
    await me(cookie).expect(401);
    await post('login', { email: f.email('leo'), password: 'contrasena-nueva-2' }).expect(204);
  });
});
