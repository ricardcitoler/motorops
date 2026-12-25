import { createTenantFixture } from './fixtures.js';

// Before importing AppModule, which reads the origins when loaded.
vi.hoisted(() => {
  process.env.EXTRA_WEB_ORIGINS = ' https://pc.ejemplo.test/ , https://otra.ejemplo.test';
});

describe('Addresses the web app is used from (e2e)', () => {
  let f: Awaited<ReturnType<typeof createTenantFixture>>;
  beforeAll(async () => {
    f = await createTenantFixture({ adminA: [['A', 'ADMIN']] });
  });
  afterAll(() => f.cleanup());

  it('accepts writes from the main one and those in EXTRA_WEB_ORIGINS, and from no other', async () => {
    const cookie = await f.login('adminA');
    const create = (origin: string) => f.http().post('/api/v1/customers').set('Cookie', cookie).set('Origin', origin).set('Sec-Fetch-Site', 'cross-site').send({ name: `Desde ${origin}` });
    await create(process.env.WEB_ORIGIN ?? 'http://localhost:3000').expect(201);
    await create('https://pc.ejemplo.test').expect(201);
    await create('https://otra.ejemplo.test').expect(201);
    await create('https://pc.ejemplo.test.malo.example').expect(403);
    await create('https://malo.example').expect(403);
  });
});
