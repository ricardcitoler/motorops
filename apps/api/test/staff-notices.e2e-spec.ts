import type { StaffNoticesDto } from '@motorops/shared';
import { createTenantFixture } from './fixtures.js';

describe('Notices inside the application (e2e)', () => {
  let f: Awaited<ReturnType<typeof createTenantFixture>>;
  const cookies: Record<string, string> = {};
  let vehicleId: string;
  let employeeId: string;

  const as = (name: string) => ({
    get: (url: string) => f.http().get(`/api/v1${url}`).set('Cookie', cookies[name]),
    put: (url: string, body: object) => f.http().put(`/api/v1${url}`).set('Cookie', cookies[name]).send(body),
    post: (url: string, body: object = {}) => f.http().post(`/api/v1${url}`).set('Cookie', cookies[name]).send(body),
  });
  const notices = async (name: string) => (await as(name).get('/staff-notices').expect(200)).body as StaffNoticesDto;
  const of = async (name: string, workOrderId: string) => (await notices(name)).items.filter((n) => n.workOrderId === workOrderId).map((n) => n.kind);
  /** An order assigned to the mechanic, with its quote sent: the token is the one in the customer's link. */
  async function quoted() {
    const wo = (await as('recepA').post('/work-orders', { vehicleId, complaint: 'Frena mal' }).expect(201)).body.id as string;
    await as('jefeA').post(`/work-orders/${wo}/assignments`, { employeeId }).expect(201);
    await as('jefeA').post(`/work-orders/${wo}/transitions`, { to: 'DIAGNOSIS' }).expect(201);
    await as('jefeA').post(`/work-orders/${wo}/tasks`, { description: 'Cambiar pastillas', estimatedMinutes: 60 }).expect(201);
    await as('jefeA').post(`/work-orders/${wo}/transitions`, { to: 'PENDING_APPROVAL' }).expect(201);
    const quote = (await as('recepA').post(`/work-orders/${wo}/quotes`).expect(201)).body.id;
    await as('recepA').post(`/quotes/${quote}/lines`, { kind: 'OTHER', description: 'Frenos', quantity: '1', unitPrice: '100' }).expect(201);
    const token = (await as('recepA').post(`/quotes/${quote}/send`).expect(201)).body.publicUrl.split('/').at(-1) as string;
    return { wo, token };
  }

  beforeAll(async () => {
    const users = { recepA: [['A', 'RECEPTION']], jefeA: [['A', 'WORKSHOP_MANAGER']], mecA: [['A', 'MECHANIC']], propioA: [['A', 'MECHANIC']], adminA: [['A', 'ADMIN']], adminB: [['B', 'ADMIN']] } as const;
    f = await createTenantFixture(users as never);
    // A custom role of the workshop that only sees orders and handles quotes.
    const role = await f.prisma.customRole.create({ data: { organizationId: f.orgs.A, name: 'Presupuestos', permissions: ['workOrders.view', 'quotes.view', 'quotes.manage'] } });
    await f.prisma.membership.update({ where: { id: f.memberships.propioA }, data: { role: null, customRoleId: role.id } });
    for (const name of Object.keys(users)) cookies[name] = await f.login(name);
    const customerId = (await as('recepA').post('/customers', { name: 'Cliente avisos' }).expect(201)).body.id;
    vehicleId = (await as('recepA').post('/vehicles', { customerId, plate: '1000AVS', make: 'Kia', model: 'Ceed' }).expect(201)).body.id;
    employeeId = (await f.prisma.employee.create({ data: { organizationId: f.orgs.A, code: 'M1', name: 'M1', hourlyCost: '20', membershipId: f.memberships.mecA } })).id;
  });
  afterAll(() => f.cleanup());

  it('the customer accepts: whoever handles quotes is told, also with a custom role, and the mechanic knows they can start', async () => {
    const { wo, token } = await quoted();
    expect(await of('mecA', wo)).toEqual(['ASSIGNED']);
    expect(await of('jefeA', wo)).toEqual([]); // whoever assigns does not notify themselves
    await f.http().post(`/api/v1/public/quotes/${token}/accept`).send({ name: 'Ana Cliente' }).expect(200);
    expect(await of('recepA', wo)).toEqual(['QUOTE_ACCEPTED']);
    expect(await of('propioA', wo)).toEqual(['QUOTE_ACCEPTED']);
    expect((await of('mecA', wo)).sort()).toEqual(['ASSIGNED', 'WORK_APPROVED']);
    expect((await notices('recepA')).items.find((n) => n.workOrderId === wo)).toMatchObject({ tag: '1000AVS', who: 'Ana Cliente', read: false });
    expect(await notices('adminB')).toEqual({ unread: 0, items: [] });
  });

  it('the customer rejects: it is notified with their name', async () => {
    const { wo, token } = await quoted();
    await f.http().post(`/api/v1/public/quotes/${token}/reject`).send({}).expect(200);
    expect((await notices('recepA')).items.find((n) => n.workOrderId === wo)).toMatchObject({ kind: 'QUOTE_REJECTED', who: 'Cliente avisos' });
    expect(await of('mecA', wo)).toEqual(['ASSIGNED']);
  });

  it('two assigned tasks of the same work order are a single unread notice', async () => {
    const wo = (await as('recepA').post('/work-orders', { vehicleId, complaint: 'Revisión' }).expect(201)).body.id as string;
    for (const description of ['Aceite', 'Filtros']) {
      const { tasks } = (await as('jefeA').post(`/work-orders/${wo}/tasks`, { description, estimatedMinutes: 30 }).expect(201)).body;
      await as('jefeA').post(`/work-orders/${wo}/assignments`, { employeeId, taskId: tasks.at(-1).id }).expect(201);
    }
    expect(await of('mecA', wo)).toEqual(['ASSIGNED']);
  });

  it("each one marks their own and not another's", async () => {
    const mine = await notices('recepA');
    expect(mine.unread).toBeGreaterThan(1);
    await as('mecA').post('/staff-notices/read', { ids: [mine.items[0].id] }).expect(204);
    expect((await notices('recepA')).unread).toBe(mine.unread);
    await as('recepA').post('/staff-notices/read', { ids: [mine.items[0].id] }).expect(204);
    expect((await notices('recepA')).unread).toBe(mine.unread - 1);
    await as('recepA').post('/staff-notices/read').expect(204);
    expect((await notices('recepA')).unread).toBe(0);
    expect((await notices('propioA')).unread).toBeGreaterThan(0);
    await f.http().get('/api/v1/staff-notices').expect(401);
  });

  it('a notice turned off stops reaching that workshop, and only that one, until it is turned on again', async () => {
    const settings = '/staff-notices/settings';
    await as('mecA').get(settings).expect(403);
    await as('recepA').put(settings, { kind: 'ASSIGNED', enabled: false }).expect(403);
    await as('adminA').put(settings, { kind: 'NO_EXISTE', enabled: false }).expect(400);
    for (let i = 0; i < 2; i++) expect((await as('adminA').put(settings, { kind: 'ASSIGNED', enabled: false }).expect(200)).body).toEqual({ muted: ['ASSIGNED'] });
    expect((await as('adminB').get(settings).expect(200)).body).toEqual({ muted: [] });
    const { wo, token } = await quoted();
    expect(await of('mecA', wo)).toEqual([]);
    await f.http().post(`/api/v1/public/quotes/${token}/accept`).send({ name: 'Ana Cliente' }).expect(200);
    expect(await of('mecA', wo)).toEqual(['WORK_APPROVED']); // the others go on
    expect((await as('adminA').put(settings, { kind: 'ASSIGNED', enabled: true }).expect(200)).body).toEqual({ muted: [] });
    expect(await of('mecA', (await quoted()).wo)).toEqual(['ASSIGNED']);
  });
});
