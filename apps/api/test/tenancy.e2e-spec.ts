import { randomUUID } from 'node:crypto';
import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import { PasswordHasher } from '@nestjs/authentication';
import { createPrismaClient, type Role } from '@motorops/db';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/setup.js';

// Creates its own workshops and users (random suffix) and deletes them at the end.
const run = randomUUID().slice(0, 8);
const password = 'test-password';
const hasher = new PasswordHasher({ logN: 10 }); // cheap on purpose, only in tests
const prisma = createPrismaClient();

const email = (name: string) => `${name}-${run}@tests.motorops.test`;

describe('Identity, roles and isolation between workshops (e2e)', () => {
  let app: INestApplication;
  let orgA: string;
  let orgB: string;
  const http = () => request(app.getHttpServer());

  async function login(name: string, organizationId?: string, ip = '127.0.0.1') {
    const res = await http()
      .post('/api/v1/auth/login')
      .set('X-Forwarded-For', ip)
      .send({ email: email(name), password, organizationId })
      .expect(204);
    return res.headers['set-cookie'][0].split(';')[0] as string;
  }

  beforeAll(async () => {
    const passwordHash = await hasher.hash(password);
    orgA = (await prisma.organization.create({ data: { name: `Test A ${run}` } })).id;
    orgB = (await prisma.organization.create({ data: { name: `Test B ${run}` } })).id;
    const members: [string, [string, Role][]][] = [
      ['recep-a', [[orgA, 'RECEPTION']]],
      ['mec-a', [[orgA, 'MECHANIC']]],
      ['conta-a', [[orgA, 'ACCOUNTING']]],
      ['recep-b', [[orgB, 'RECEPTION']]],
      ['multi', [[orgA, 'ADMIN'], [orgB, 'WORKSHOP_MANAGER']]],
    ];
    for (const [name, roles] of members) {
      await prisma.user.create({
        data: {
          email: email(name),
          name,
          passwordHash,
          memberships: { create: roles.map(([organizationId, role]) => ({ organizationId, role })) },
        },
      });
    }

    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PasswordHasher)
      .useValue(hasher)
      .compile();
    app = configureApp(moduleRef.createNestApplication());
    await app.init();
  });

  afterAll(async () => {
    await app.close();
    const where = { organizationId: { in: [orgA, orgB] } };
    await prisma.customer.deleteMany({ where });
    await prisma.membership.deleteMany({ where });
    await prisma.user.deleteMany({ where: { email: { endsWith: `-${run}@tests.motorops.test` } } });
    await prisma.organization.deleteMany({ where: { id: { in: [orgA, orgB] } } });
    await prisma.$disconnect();
  });

  it('rejects requests without a session and wrong passwords', async () => {
    await http().get('/api/v1/me').expect(401);
    await http().get('/api/v1/customers').expect(401);
    await http()
      .post('/api/v1/auth/login')
      .send({ email: email('recep-a'), password: 'mal' })
      .expect(401);
    await http()
      .post('/api/v1/auth/login')
      .send({ email: email('no-existe'), password })
      .expect(401);
  });

  it("signing in opens a session in the user's workshop", async () => {
    const cookie = await login('recep-a');
    const me = await http().get('/api/v1/me').set('Cookie', cookie).expect(200);
    expect(me.body.organization.id).toBe(orgA);
    expect(me.body.role).toBe('RECEPTION');
  });

  it("a workshop cannot read or modify another's customers even if it knows the id", async () => {
    const a = await login('recep-a');
    const b = await login('recep-b');

    const created = await http()
      .post('/api/v1/customers')
      .set('Cookie', a)
      .send({ name: 'Cliente de A', email: 'a@example.test' })
      .expect(201);
    const id = created.body.id as string;

    await http().get(`/api/v1/customers/${id}`).set('Cookie', a).expect(200);
    await http().get(`/api/v1/customers/${id}`).set('Cookie', b).expect(404);
    await http().patch(`/api/v1/customers/${id}`).set('Cookie', b).send({ name: 'robado' }).expect(404);

    const listB = await http().get('/api/v1/customers').set('Cookie', b).expect(200);
    expect(listB.body.items.map((c: { id: string }) => c.id)).not.toContain(id);

    // The workshop cannot be slipped into the body: it is ignored and the session's rules.
    const sneaky = await http()
      .post('/api/v1/customers')
      .set('Cookie', b)
      .send({ name: 'Intruso', organizationId: orgA })
      .expect(201);
    expect((await prisma.customer.findUnique({ where: { id: sneaky.body.id } }))!.organizationId).toBe(orgB);
  });

  it('applies permissions by role', async () => {
    const mec = await login('mec-a');
    const conta = await login('conta-a');
    await http().get('/api/v1/customers').set('Cookie', mec).expect(403);
    await http().get('/api/v1/customers').set('Cookie', conta).expect(200);
    await http().post('/api/v1/customers').set('Cookie', mec).send({ name: 'X' }).expect(403);
    await http().post('/api/v1/customers').set('Cookie', conta).send({ name: 'X' }).expect(201);
  });

  it('validates the input data', async () => {
    const a = await login('recep-a');
    await http().post('/api/v1/customers').set('Cookie', a).send({ name: '' }).expect(400);
    await http().get('/api/v1/customers?pageSize=1000').set('Cookie', a).expect(400);
    await http().get('/api/v1/customers/no-es-uuid').set('Cookie', a).expect(400);
  });

  it('a user of two workshops switches workshop and cannot choose one that is not theirs', async () => {
    const cookie = await login('multi');
    expect((await http().get('/api/v1/me').set('Cookie', cookie)).body.organization.id).toBe(orgA);

    const switched = await http()
      .post('/api/v1/auth/organization')
      .set('Cookie', cookie)
      .send({ organizationId: orgB })
      .expect(204);
    const rotated = switched.headers['set-cookie'][0].split(';')[0] as string;
    const me = await http().get('/api/v1/me').set('Cookie', rotated).expect(200);
    expect(me.body.organization.id).toBe(orgB);
    expect(me.body.role).toBe('WORKSHOP_MANAGER');
    // The previous cookie stops being valid after the rotation.
    await http().get('/api/v1/me').set('Cookie', cookie).expect(401);

    const recepA = await login('recep-a');
    await http()
      .post('/api/v1/auth/organization')
      .set('Cookie', recepA)
      .send({ organizationId: orgB })
      .expect(403);
    await http().post('/api/v1/auth/login').send({ email: email('recep-b'), password, organizationId: orgA }).expect(403);
  });

  it('deactivating the membership ends the session at once', async () => {
    const cookie = await login('conta-a');
    await prisma.membership.updateMany({ where: { organizationId: orgA, user: { email: email('conta-a') } }, data: { active: false } });
    await http().get('/api/v1/me').set('Cookie', cookie).expect(401);
  });

  it('logout closes the session', async () => {
    const cookie = await login('recep-b');
    await http().post('/api/v1/auth/logout').set('Cookie', cookie).expect(204);
    await http().get('/api/v1/me').set('Cookie', cookie).expect(401);
  });

  it("one client's failures do not block the account owner's sign-in from another IP", async () => {
    const attempt = (ip: string, pass: string) =>
      http().post('/api/v1/auth/login').set('X-Forwarded-For', ip).send({ email: email('recep-b'), password: pass });
    for (let i = 0; i < 5; i++) await attempt('203.0.113.7', 'mala').expect(401);
    await attempt('203.0.113.7', 'mala').expect(429);
    await attempt('198.51.100.9', password).expect(204);
  });

  it('spreading the attempts across many addresses does not work either', async () => {
    const attempt = (i: number) => http().post('/api/v1/auth/login').set('X-Forwarded-For', `203.0.114.${i}`).send({ email: email('repartido'), password: 'mala' });
    for (let i = 0; i < 50; i++) await attempt(i).expect(401);
    await attempt(200).expect(429);
  }, 60_000);

  it('responses cannot be embedded in another website, run nothing and do not say what they are made with', async () => {
    const { headers } = await http().get('/api/v1/health').expect(200);
    expect(headers['content-security-policy']).toMatch(/script-src 'none'.*frame-ancestors 'self'/);
    expect(headers['x-content-type-options']).toBe('nosniff');
    expect(headers['x-powered-by']).toBeUndefined();
  });

  it('the general limit counts per user: whoever uses it up does not leave colleagues on their connection without service', async () => {
    const ip = '203.0.113.50';
    const me = (cookie?: string) => {
      const req = http().get('/api/v1/me').set('X-Forwarded-For', ip);
      return cookie ? req.set('Cookie', cookie) : req;
    };
    const [busy, colleague] = [await login('mec-a', undefined, ip), await login('multi', orgA, ip)];
    for (let i = 0; i < 300; i++) await me(busy).expect(200);
    await me(busy).expect(429);
    await me(colleague).expect(200);
    // Neither another session nor another connection gives the same user more requests.
    await http().get('/api/v1/me').set('X-Forwarded-For', '203.0.113.51').set('Cookie', await login('mec-a', undefined, ip)).expect(429);
  }, 30_000); // 300 requests in a row

  it('without a session it still counts by IP, and a made-up cookie does not change counter', async () => {
    const reset = (ip: string, i: number) =>
      http().post('/api/v1/auth/reset-password').set('X-Forwarded-For', ip).set('Cookie', `__Host-sid=inventada-${i}`).send({ token: 'x'.repeat(43), password });
    for (let i = 0; i < 10; i++) expect((await reset('203.0.113.60', i)).status).not.toBe(429);
    await reset('203.0.113.60', 99).expect(429);
    expect((await reset('203.0.113.61', 0)).status).not.toBe(429);
  });
});

describe('Sign-in attempt limit (e2e)', () => {
  it('from the sixth attempt per account and IP it answers 429', async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    const app = configureApp(moduleRef.createNestApplication());
    await app.init();
    const attempt = () =>
      request(app.getHttpServer()).post('/api/v1/auth/login').send({ email: email('fuerza-bruta'), password: 'x' });
    for (let i = 0; i < 5; i++) await attempt().expect(401);
    await attempt().expect(429);
    await app.close();
  });
});
