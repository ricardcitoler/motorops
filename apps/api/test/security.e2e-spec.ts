import { createHash } from 'node:crypto';
import { crc32, deflateSync } from 'node:zlib';
import QRCode from 'qrcode';
import { createTenantFixture } from './fixtures.js';

/** PNG with colour and transparency (like a browser canvas's) with the given data. */
function png(width: number, height: number, idat: Buffer) {
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(crc32(body), body.length + 4);
    return out;
  };
  const header = Buffer.from([0, 0, 0, 0, 0, 0, 0, 0, 8, 6, 0, 0, 0]);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  const image = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', header), chunk('IDAT', idat), chunk('IEND', Buffer.alloc(0))]);
  return `data:image/png;base64,${image.toString('base64')}`;
}

/** Regressions from the audit of 24/12/2026 (docs/auditoria-seguridad.md). */
describe('Security audit (e2e)', () => {
  let f: Awaited<ReturnType<typeof createTenantFixture>>;
  const cookies: Record<string, string> = {};
  const password = 'test-password';

  beforeAll(async () => {
    f = await createTenantFixture({ admin: [['A', 'ADMIN']], leo: [['A', 'MECHANIC']], victima: [['A', 'RECEPTION']], compartida: [['A', 'RECEPTION']], jefaB: [['B', 'ADMIN']], doble: [['A', 'MECHANIC'], ['B', 'MECHANIC']] });
    for (const name of ['admin', 'leo', 'jefaB']) cookies[name] = await f.login(name);
  });
  afterAll(() => f.cleanup());

  const as = (name: string) => ({
    get: (url: string) => f.http().get(`/api/v1${url}`).set('Cookie', cookies[name]),
    post: (url: string, body: object) => f.http().post(`/api/v1${url}`).set('Cookie', cookies[name]).send(body),
    patch: (url: string, body: object) => f.http().patch(`/api/v1${url}`).set('Cookie', cookies[name]).send(body),
  });

  it.each(['/api/v1/auth/LOGIN', '/api/v1/auth/login/'])('the attempt limit per account is not dodged by writing the route differently (%s)', async (path) => {
    const ip = path.endsWith('/') ? '203.0.113.80' : '203.0.113.81';
    const attempt = () => f.http().post(path).set('X-Forwarded-For', ip).send({ email: f.email('victima'), password: 'mala' });
    for (let i = 0; i < 5; i++) await attempt().expect(401);
    await attempt().expect(429);
  });

  it("resetting someone's password also expires their MCP keys and recovery links", async () => {
    const { userId } = await f.prisma.membership.findUniqueOrThrow({ where: { id: f.memberships.leo } });
    const expiresAt = new Date(Date.now() + 3_600_000);
    await f.prisma.mcpKey.create({ data: { id: `test-${userId}`, organizationId: f.orgs.A, userId, name: 'Vieja', hash: 'x', expiresAt } });
    await f.prisma.passwordReset.create({ data: { userId, expiresAt } });
    await as('admin').patch(`/memberships/${f.memberships.leo}`, { password: 'contrasena-nueva-1' }).expect(200);
    expect(await f.prisma.mcpKey.count({ where: { userId } })).toBe(0);
    expect(await f.prisma.passwordReset.count({ where: { userId, usedAt: null } })).toBe(0);
    await as('leo').get('/me').expect(401);
  });

  it("one's own password is not changed from Access, which does not ask for the current one", async () => {
    await as('admin').patch(`/memberships/${f.memberships.admin}`, { password: 'contrasena-nueva-1' }).expect(409);
    await f.http().post('/api/v1/auth/login').send({ email: f.email('admin'), password }).expect(204);
  });

  it('granting, changing and removing access is audited, without the password', async () => {
    const { id } = (await as('admin').post('/memberships', { email: f.email('nuevo'), name: 'Nuevo', role: 'MECHANIC', password: 'contrasena-larga-1' }).expect(201)).body;
    await as('admin').patch(`/memberships/${id}`, { role: 'RECEPTION', password: 'contrasena-larga-2' }).expect(200);
    await as('admin').patch(`/memberships/${id}`, { active: false }).expect(200);
    const events = await f.prisma.auditEvent.findMany({ where: { organizationId: f.orgs.A, resourceType: 'Membership', resourceId: id }, orderBy: { at: 'asc' } });
    expect(events.map((e) => [e.action, e.before, e.after])).toEqual([
      ['membership.create', null, { email: f.email('nuevo'), role: 'MECHANIC', active: true }],
      ['membership.update', { role: 'MECHANIC', active: true }, { role: 'RECEPTION', active: true, passwordReset: true }],
      ['membership.update', { role: 'RECEPTION', active: true }, { role: 'RECEPTION', active: false }],
    ]);
    expect(JSON.stringify(events)).not.toContain('contrasena');
  });

  it('whoever created the account in one workshop does not get into another that adds the same email with that password', async () => {
    const email = f.email('compartida');
    const { id: userId } = await f.prisma.user.findUniqueOrThrow({ where: { email } });
    let ip = 0; // One per attempt: the account limit is not tested here.
    const enter = (pass: string, org: 'A' | 'B') => f.http().post('/api/v1/auth/login').set('X-Forwarded-For', `198.51.100.${++ip}`).send({ email, password: pass, organizationId: f.orgs[org] });
    // The worker sends the email: here the fingerprint of a known link is set.
    const link = async (token: string) => {
      const row = await f.prisma.passwordReset.findFirstOrThrow({ where: { userId, usedAt: null, membershipId: { not: null } } });
      await f.prisma.passwordReset.update({ where: { id: row.id }, data: { tokenHash: createHash('sha256').update(token).digest('hex'), sentAt: new Date(), createdAt: new Date(0) } });
      return token;
    };
    const accept = (token: string, newPassword: string) => f.http().post('/api/v1/auth/reset-password').set('X-Forwarded-For', '203.0.113.90').send({ token, newPassword });

    const created = (await as('jefaB').post('/memberships', { email, name: 'Da igual', role: 'ADMIN' }).expect(201)).body;
    // It does not show the name they have in the other workshop.
    expect(created).toMatchObject({ name: email, active: false, pending: true });
    expect((await as('jefaB').get('/memberships?q=compartida').expect(200)).body.items[0].name).toBe(email);
    await enter(password, 'B').expect(403);
    await enter(password, 'A').expect(204);
    // The administrator does not get around it, and resending is throttled.
    await as('jefaB').patch(`/memberships/${created.id}`, { active: true }).expect(409);
    await as('jefaB').post(`/memberships/${created.id}/invitation`, {}).expect(409);
    await as('admin').post(`/memberships/${created.id}/invitation`, {}).expect(404);

    // A resent link or a removed access invalidate the previous one.
    const first = await link('a'.repeat(43));
    await as('jefaB').post(`/memberships/${created.id}/invitation`, {}).expect(204);
    await accept(first, 'contrasena-propia-1').expect(422);
    const second = await link('b'.repeat(43));
    await as('jefaB').patch(`/memberships/${created.id}`, { active: false }).expect(200);
    await accept(second, 'contrasena-propia-1').expect(422);
    await as('jefaB').post(`/memberships/${created.id}/invitation`, {}).expect(204);

    // Resetting the password the normal way confirms nothing.
    await f.prisma.passwordReset.create({ data: { userId, expiresAt: new Date(Date.now() + 3_600_000), tokenHash: createHash('sha256').update('c'.repeat(43)).digest('hex') } });
    await accept('c'.repeat(43), 'contrasena-propia-1').expect(204);
    await enter('contrasena-propia-1', 'B').expect(403);

    const third = await link('d'.repeat(43));
    await accept(third, 'contrasena-propia-1').expect(422);
    await accept(third, 'contrasena-propia-2').expect(204);
    await enter('contrasena-propia-1', 'B').expect(401);
    await enter('contrasena-propia-2', 'B').expect(204);
    await enter('contrasena-propia-2', 'A').expect(204);
    // And the first workshop can no longer set another password for them.
    await as('admin').patch(`/memberships/${f.memberships.compartida}`, { password: 'contrasena-ajena-1' }).expect(409);
    expect((await as('jefaB').get(`/memberships?q=${encodeURIComponent(email)}`).expect(200)).body.items[0]).toMatchObject({ name: 'compartida', active: true, pending: false });
    expect(await f.prisma.auditEvent.count({ where: { organizationId: f.orgs.B, action: 'membership.confirm', resourceId: created.id, actorUserId: userId } })).toBe(1);
  });

  it('whoever is already in two workshops still signs in to both with their password', async () => {
    for (const org of ['A', 'B'] as const) await f.http().post('/api/v1/auth/login').send({ email: f.email('doble'), password, organizationId: f.orgs[org] }).expect(204);
  });

  it('a broken or oversized signature is rejected on saving: it does not reach the PDF generator', async () => {
    const customer = (await as('admin').post('/customers', { name: 'Cliente' }).expect(201)).body.id;
    const vehicle = (await as('admin').post('/vehicles', { customerId: customer, plate: '9876SEC', make: 'Seat', model: 'Ibiza' }).expect(201)).body.id;
    const wo = (await as('admin').post('/work-orders', { vehicleId: vehicle, complaint: 'Revisión' }).expect(201)).body.id;
    const sign = (image: string) => as('admin').post(`/work-orders/${wo}/signatures`, { kind: 'RECEPTION', signerName: 'Ana', image });
    const rows = (width: number, height: number, filter = 0) => {
      const raw = Buffer.alloc(height * (1 + width * 4));
      for (let y = 0; y < height; y++) raw[y * (1 + width * 4)] = filter;
      return deflateSync(raw);
    };
    const bad = {
      'datos que no se descomprimen': png(900, 300, Buffer.alloc(200, 7)),
      'enorme al descomprimir': png(900, 300, rows(4000, 4000)),
      'medidas falsas': png(60_000, 60_000, rows(900, 300)),
      'filas incompletas': png(900, 300, rows(900, 20)),
      'filtro inexistente': png(900, 300, rows(900, 300, 9)),
      'archivo cortado': png(900, 300, rows(900, 300)).slice(0, -40).replace(/=*$/, ''),
    };
    for (const [name, image] of Object.entries(bad)) expect([name, (await sign(image)).status]).toEqual([name, 422]);
    await sign(png(900, 300, rows(900, 300))).expect(201);
    await as('admin').get(`/work-orders/${wo}/signatures/RECEPTION/pdf`).expect(200);
    await f.prisma.workOrder.update({ where: { id: wo }, data: { status: 'COMPLETED' } });
    await as('admin').post(`/work-orders/${wo}/signatures`, { kind: 'DELIVERY', signerName: 'Ana', image: `data:image/png;base64,${(await QRCode.toBuffer('firma')).toString('base64')}` }).expect(201);
  });
});
