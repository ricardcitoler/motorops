import { PERMISSION_KEYS, rolePermissions, ROLES, withRequired } from '@motorops/shared';
import { createTenantFixture } from './fixtures.js';

describe("The workshop's custom roles (e2e)", () => {
  let f: Awaited<ReturnType<typeof createTenantFixture>>;
  const cookies: Record<string, string> = {};
  beforeAll(async () => {
    f = await createTenantFixture({ adminA: [['A', 'ADMIN']], helperA: [['A', 'RECEPTION']], mechA: [['A', 'MECHANIC']], adminB: [['B', 'ADMIN']], bossAB: [['A', 'RECEPTION'], ['B', 'ADMIN']] });
    for (const name of ['adminA', 'helperA', 'adminB']) cookies[name] = await f.login(name);
  });
  afterAll(() => f.cleanup());
  const as = (name: string) => ({
    get: (url: string) => f.http().get(`/api/v1${url}`).set('Cookie', cookies[name]),
    post: (url: string, body: object) => f.http().post(`/api/v1${url}`).set('Cookie', cookies[name]).send(body),
    patch: (url: string, body: object) => f.http().patch(`/api/v1${url}`).set('Cookie', cookies[name]).send(body),
    delete: (url: string) => f.http().delete(`/api/v1${url}`).set('Cookie', cookies[name]),
  });

  it('built-in roles already include what each permission needs and the administrator has them all', () => {
    for (const r of ROLES) expect(withRequired(rolePermissions(r))).toEqual(rolePermissions(r));
    expect(rolePermissions('ADMIN')).toEqual([...PERMISSION_KEYS]);
  });

  it('it is created, assigned, applies at once and is not deleted while in use', async () => {
    const { body: role } = await as('adminA').post('/roles', { name: 'Comercial', permissions: ['customers.manage'] }).expect(201);
    expect(role).toMatchObject({ name: 'Comercial', permissions: ['customers.view', 'customers.manage'], members: 0 });
    await as('adminA').post('/roles', { name: 'COMERCIAL', permissions: ['customers.view'] }).expect(409);
    await as('adminA').post('/roles', { name: 'Raro', permissions: ['no.existe'] }).expect(400);

    await as('adminA').patch(`/memberships/${f.memberships.helperA}`, { role: role.id }).expect(200);
    expect((await as('helperA').get('/me').expect(200)).body).toMatchObject({ role: null, roleName: 'Comercial', permissions: role.permissions });
    await as('helperA').get('/customers').expect(200);
    await as('helperA').get('/vehicles').expect(403);
    await as('helperA').get('/roles').expect(403);

    await as('adminA').patch(`/roles/${role.id}`, { name: 'Comercial', permissions: ['vehicles.view'] }).expect(200);
    await as('helperA').get('/customers').expect(403);
    await as('helperA').get('/vehicles').expect(200);

    await as('adminA').delete(`/roles/${role.id}`).expect(409);
    await as('adminA').patch(`/memberships/${f.memberships.helperA}`, { role: 'RECEPTION' }).expect(200);
    await as('adminA').delete(`/roles/${role.id}`).expect(204);
    const audit = await as('adminA').get('/reports/audit?pageSize=50');
    if (audit.status === 200) expect(JSON.stringify(audit.body)).toContain('role.delete');
  });

  it('without "see all work orders" only the assigned ones are seen', async () => {
    const customer = (await as('adminA').post('/customers', { name: 'Cliente' }).expect(201)).body;
    const vehicleId = (await as('adminA').post('/vehicles', { customerId: customer.id, plate: '1234BCD', make: 'Seat', model: 'León' }).expect(201)).body.id;
    const wo = (await as('adminA').post('/work-orders', { vehicleId, complaint: 'x' }).expect(201)).body;
    const make = async (name: string, permissions: string[]) => (await as('adminA').post('/roles', { name, permissions }).expect(201)).body.id;
    const own = await make('Solo lo suyo', ['workOrders.work']);
    const all = await make('Todo', ['workOrders.viewAll']);
    await as('adminA').patch(`/memberships/${f.memberships.helperA}`, { role: own }).expect(200);
    await as('helperA').get(`/work-orders/${wo.id}`).expect(404);
    await as('adminA').patch(`/memberships/${f.memberships.helperA}`, { role: all }).expect(200);
    await as('helperA').get(`/work-orders/${wo.id}`).expect(200);
    await as('helperA').post(`/work-orders/${wo.id}/transitions`, { to: 'DIAGNOSIS' }).expect(403);
  });

  it('whoever manages access with a custom role cannot grant themselves or touch more than they have', async () => {
    const id = (await as('adminA').post('/roles', { name: 'Gestor', permissions: ['users.manage', 'customers.manage'] }).expect(201)).body.id;
    await as('adminA').patch(`/memberships/${f.memberships.helperA}`, { role: id }).expect(200);
    const helper = as('helperA');
    await helper.post('/roles', { name: 'Trampa', permissions: ['settings.manage'] }).expect(403);
    await helper.patch(`/roles/${id}`, { name: 'Gestor', permissions: ['users.manage', 'audit.view'] }).expect(403);
    await helper.patch(`/memberships/${f.memberships.mechA}`, { role: 'ADMIN' }).expect(403);
    await helper.patch(`/memberships/${f.memberships.adminA}`, { password: 'contrasena-larga-1' }).expect(403);
    await helper.patch(`/memberships/${f.memberships.adminA}`, { active: false }).expect(403);
    await helper.patch(`/memberships/${f.memberships.helperA}`, { role: 'ADMIN' }).expect(403);
    await helper.post('/roles', { name: 'Vista', permissions: ['customers.view'] }).expect(201);
  });

  it("a workshop does not use another's roles nor change the password of someone who is also in another", async () => {
    const id = (await as('adminA').post('/roles', { name: 'De A', permissions: ['customers.view'] }).expect(201)).body.id;
    await as('adminB').patch(`/roles/${id}`, { name: 'x', permissions: ['customers.view'] }).expect(404);
    await as('adminB').delete(`/roles/${id}`).expect(404);
    await as('adminB').patch(`/memberships/${f.memberships.adminB}`, { role: id }).expect(404);
    expect((await as('adminB').get('/roles').expect(200)).body).toEqual([]);
    const members = (await as('adminA').get('/memberships?pageSize=50').expect(200)).body.items as { id: string; name: string }[];
    const shared = members.find((m) => m.name === 'bossAB')!;
    await as('adminA').patch(`/memberships/${shared.id}`, { password: 'contrasena-larga-1' }).expect(409);
    await as('adminA').patch(`/memberships/${shared.id}`, { name: 'bossAB', role: 'MECHANIC' }).expect(200);
  });
});
