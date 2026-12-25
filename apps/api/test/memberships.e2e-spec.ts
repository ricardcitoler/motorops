import { createTenantFixture } from './fixtures.js';

describe('Access to the application (e2e)', () => {
  let f: Awaited<ReturnType<typeof createTenantFixture>>;
  const cookies: Record<string, string> = {};

  beforeAll(async () => {
    f = await createTenantFixture({
      adminA: [['A', 'ADMIN']],
      jefeA: [['A', 'WORKSHOP_MANAGER']],
      otroAdminA: [['A', 'ADMIN']],
      adminB: [['B', 'ADMIN']],
    });
    for (const name of ['adminA', 'jefeA', 'otroAdminA', 'adminB']) cookies[name] = await f.login(name);
  });

  afterAll(() => f.cleanup());

  const as = (name: string) => ({
    get: (url: string) => f.http().get(`/api/v1${url}`).set('Cookie', cookies[name]),
    post: (url: string, body: object) => f.http().post(`/api/v1${url}`).set('Cookie', cookies[name]).send(body),
    patch: (url: string, body: object) => f.http().patch(`/api/v1${url}`).set('Cookie', cookies[name]).send(body),
  });

  it('only the administrator manages access', async () => {
    await as('jefeA').get('/memberships').expect(403);
    const list = (await as('adminA').get('/memberships').expect(200)).body;
    // The three from workshop A, and none from B.
    expect(list.total).toBe(3);
    expect(list.items.map((m: { name: string }) => m.name).sort()).toEqual(['adminA', 'jefeA', 'otroAdminA']);
    expect(list.items.find((m: { name: string }) => m.name === 'adminA')).toMatchObject({ role: 'ADMIN', active: true, self: true });
  });

  it('registers an access with its role and links it to an employee', async () => {
    const employee = (await as('adminA').post('/employees', { code: 'E99', name: 'Nuevo Trabajador', hourlyCost: '20' }).expect(201)).body;
    const email = f.email('nuevo');
    await as('adminA').post('/memberships', { email, name: 'Nuevo Usuario', role: 'MECHANIC' }).expect(422);
    const created = (await as('adminA')
      .post('/memberships', { email, name: 'Nuevo Usuario', role: 'MECHANIC', password: 'contrasena-larga-1', employeeId: employee.id })
      .expect(201)).body;
    expect(created).toMatchObject({ email, name: 'Nuevo Usuario', role: 'MECHANIC', active: true, employeeName: 'Nuevo Trabajador', self: false });

    // Signs in with that password and sees what their role allows, nothing more.
    const res = await f.http().post('/api/v1/auth/login').send({ email, password: 'contrasena-larga-1' }).expect(204);
    const cookie = res.headers['set-cookie'][0].split(';')[0] as string;
    expect((await f.http().get('/api/v1/me').set('Cookie', cookie).expect(200)).body).toMatchObject({ role: 'MECHANIC' });
    await f.http().get('/api/v1/memberships').set('Cookie', cookie).expect(403);

    // Changing the role takes effect on the user's next request.
    await as('adminA').patch(`/memberships/${created.id}`, { role: 'RECEPTION', password: null }).expect(200);
    expect((await f.http().get('/api/v1/me').set('Cookie', cookie).expect(200)).body).toMatchObject({ role: 'RECEPTION' });

    // Once access is removed, they can no longer sign in.
    await as('adminA').patch(`/memberships/${created.id}`, { active: false }).expect(200);
    await f.http().post('/api/v1/auth/login').send({ email, password: 'contrasena-larga-1' }).expect(403);
  });

  it('nobody changes their own access and the workshop is not left without an administrator', async () => {
    const mine = (await as('adminA').get('/memberships').expect(200)).body.items.find((m: { self: boolean }) => m.self);
    expect((await as('adminA').patch(`/memberships/${mine.id}`, { active: false }).expect(409)).body.message).toBe('No puedes cambiar tu propio acceso');
    await as('adminA').patch(`/memberships/${mine.id}`, { role: 'MECHANIC' }).expect(409);
    // The name, yes.
    expect((await as('adminA').patch(`/memberships/${mine.id}`, { name: 'Ana Admin' }).expect(200)).body.name).toBe('Ana Admin');

    const other = (await as('adminA').get('/memberships').expect(200)).body.items.find((m: { name: string }) => m.name === 'otroAdminA');
    await as('adminA').patch(`/memberships/${other.id}`, { active: false }).expect(200);
    // Only one active administrator is left: they cannot be removed.
    const refreshed = (await as('adminA').get('/memberships').expect(200)).body.items.find((m: { name: string }) => m.name === 'Ana Admin');
    expect(refreshed.id).toBe(mine.id);
    const asOther = (await as('adminB').get('/memberships').expect(200)).body;
    expect(asOther.total).toBe(1);
  });

  it("does not touch another workshop's access", async () => {
    const mineB = (await as('adminB').get('/memberships').expect(200)).body.items[0];
    await as('adminA').patch(`/memberships/${mineB.id}`, { role: 'MECHANIC' }).expect(404);
  });
});
