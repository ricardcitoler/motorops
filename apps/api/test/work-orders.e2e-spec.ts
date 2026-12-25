import { createTenantFixture } from './fixtures.js';

describe('Calendar and work orders (e2e)', () => {
  let f: Awaited<ReturnType<typeof createTenantFixture>>;
  const cookies: Record<string, string> = {};
  let vehicleA: string;
  let vehicleB: string;
  let mechanicEmployee: string;
  let otherEmployee: string;

  beforeAll(async () => {
    f = await createTenantFixture({
      recepA: [['A', 'RECEPTION']],
      jefeA: [['A', 'WORKSHOP_MANAGER']],
      mecA: [['A', 'MECHANIC']],
      mec2A: [['A', 'MECHANIC']],
      contaA: [['A', 'ACCOUNTING']],
      adminB: [['B', 'ADMIN']],
    });
    for (const name of ['recepA', 'jefeA', 'mecA', 'mec2A', 'contaA', 'adminB']) cookies[name] = await f.login(name);

    const customer = (await as('recepA').post('/customers', { name: 'Cliente OT' }).expect(201)).body.id;
    vehicleA = (
      await as('recepA').post('/vehicles', { customerId: customer, plate: '1234 BCD', make: 'Seat', model: 'León', odometer: 1000 }).expect(201)
    ).body.id;
    const customerB = (await as('adminB').post('/customers', { name: 'Cliente B' }).expect(201)).body.id;
    vehicleB = (await as('adminB').post('/vehicles', { customerId: customerB, plate: '9999ZZZ', make: 'Kia', model: 'Rio' }).expect(201)).body.id;

    const employee = (code: string, membershipId?: string) =>
      f.prisma.employee.create({ data: { organizationId: f.orgs.A, code, name: code, hourlyCost: '20.00', membershipId } });
    mechanicEmployee = (await employee('M1', f.memberships.mecA)).id;
    otherEmployee = (await employee('M2', f.memberships.mec2A)).id;
  });

  afterAll(() => f.cleanup());

  const as = (name: string) => ({
    get: (url: string) => f.http().get(`/api/v1${url}`).set('Cookie', cookies[name]),
    post: (url: string, body: object) => f.http().post(`/api/v1${url}`).set('Cookie', cookies[name]).send(body),
    patch: (url: string, body: object) => f.http().patch(`/api/v1${url}`).set('Cookie', cookies[name]).send(body),
    delete: (url: string) => f.http().delete(`/api/v1${url}`).set('Cookie', cookies[name]),
  });
  const transition = (who: string, id: string, body: object) => as(who).post(`/work-orders/${id}/transitions`, body);

  describe('appointments', () => {
    it('prevents two overlapping scheduled appointments of the same vehicle', async () => {
      const slot = { vehicleId: vehicleA, startAt: '2027-01-11T08:00:00Z', endAt: '2027-01-11T09:00:00Z', reason: 'Revisión' };
      const first = await as('recepA').post('/appointments', slot).expect(201);
      expect(first.body).toMatchObject({ plate: '1234BCD', customerName: 'Cliente OT', status: 'SCHEDULED' });
      await as('recepA').post('/appointments', { ...slot, startAt: '2027-01-11T08:30:00Z', endAt: '2027-01-11T09:30:00Z' }).expect(409);
      // Right after, without overlapping: allowed.
      await as('recepA').post('/appointments', { ...slot, startAt: '2027-01-11T09:00:00Z', endAt: '2027-01-11T10:00:00Z' }).expect(201);
      // With the first one cancelled, the slot becomes free.
      await as('recepA').patch(`/appointments/${first.body.id}`, { status: 'CANCELLED' }).expect(200);
      await as('recepA').post('/appointments', { ...slot, endAt: '2027-01-11T08:45:00Z' }).expect(201);
    });

    it('validates that the end is after the start and lists by range', async () => {
      await as('recepA')
        .post('/appointments', { vehicleId: vehicleA, startAt: '2027-01-12T10:00:00Z', endAt: '2027-01-12T09:00:00Z', reason: 'x' })
        .expect(400);
      const list = await as('recepA').get('/appointments?from=2027-01-11T00:00:00Z&to=2027-01-12T00:00:00Z').expect(200);
      expect(list.body).toHaveLength(3);
    });

    it('isolates workshops and roles', async () => {
      await as('adminB')
        .post('/appointments', { vehicleId: vehicleA, startAt: '2027-01-13T08:00:00Z', endAt: '2027-01-13T09:00:00Z', reason: 'x' })
        .expect(404);
      const list = await as('adminB').get('/appointments?from=2027-01-11T00:00:00Z&to=2027-01-12T00:00:00Z').expect(200);
      expect(list.body).toHaveLength(0);
      await as('mecA').get('/appointments?from=2027-01-11T00:00:00Z&to=2027-01-12T00:00:00Z').expect(403);
    });
  });

  describe('work order flow', () => {
    let id: string;
    let diagnosisTask: string;
    let repairTask: string;

    it('the front desk opens the work order from the appointment: sequential number, appointment received and km updated', async () => {
      const appointment = (
        await as('recepA')
          .post('/appointments', { vehicleId: vehicleA, startAt: '2027-02-01T08:00:00Z', endAt: '2027-02-01T09:00:00Z', reason: 'Ruido al frenar' })
          .expect(201)
      ).body;
      const res = await as('recepA')
        .post('/work-orders', { vehicleId: vehicleA, appointmentId: appointment.id, complaint: 'Ruido al frenar', odometerIn: 1500 })
        .expect(201);
      id = res.body.id;
      expect(res.body).toMatchObject({ code: 'OT-00001', status: 'DRAFT', plate: '1234BCD', customerName: 'Cliente OT' });
      expect(res.body.transitions).toHaveLength(1);
      expect((await as('recepA').get(`/appointments/${appointment.id}`)).body.status).toBe('ARRIVED');
      expect((await as('recepA').get(`/vehicles/${vehicleA}`)).body.odometer).toBe(1500);
      // The appointment is already received: it does not open another work order.
      await as('recepA').post('/work-orders', { vehicleId: vehicleA, appointmentId: appointment.id, complaint: 'x' }).expect(409);
      const second = await as('recepA').post('/work-orders', { vehicleId: vehicleA, complaint: 'Otra' }).expect(201);
      expect(second.body.code).toBe('OT-00002');
    });

    it('work order numbers without duplicates when created at once', async () => {
      const res = await Promise.all(
        Array.from({ length: 5 }, () => as('recepA').post('/work-orders', { vehicleId: vehicleA, complaint: 'Paralela' })),
      );
      const numbers = res.map((r) => (expect(r.status).toBe(201), r.body.number));
      expect(new Set(numbers).size).toBe(5);
    });

    it('diagnosis: tasks, only the non-billable one is worked on', async () => {
      await transition('recepA', id, { to: 'DIAGNOSIS' }).expect(201);
      // The front desk does not manage tasks.
      await as('recepA').post(`/work-orders/${id}/tasks`, { description: 'x' }).expect(403);
      diagnosisTask = (
        await as('jefeA').post(`/work-orders/${id}/tasks`, { description: 'Diagnosis de frenos', billable: false }).expect(201)
      ).body.tasks[0].id;
      const res = await as('jefeA').post(`/work-orders/${id}/tasks`, { description: 'Cambiar pastillas', estimatedMinutes: 60 }).expect(201);
      repairTask = res.body.tasks[1].id;
      await as('jefeA').patch(`/work-orders/${id}/tasks/${diagnosisTask}`, { status: 'DONE' }).expect(200);
      await as('jefeA').patch(`/work-orders/${id}/tasks/${repairTask}`, { status: 'IN_PROGRESS' }).expect(409);
      await as('jefeA').patch(`/work-orders/${id}`, { diagnosis: 'Pastillas al 10 %' }).expect(200);
    });

    it('recorded approval: who, when and which tasks', async () => {
      await transition('jefeA', id, { to: 'APPROVED' }).expect(409);
      await transition('recepA', id, { to: 'PENDING_APPROVAL' }).expect(403);
      await transition('jefeA', id, { to: 'PENDING_APPROVAL' }).expect(201);
      const res = await transition('recepA', id, { to: 'APPROVED', reason: 'Aceptado por teléfono' }).expect(201);
      expect(res.body.tasks.find((t: { id: string }) => t.id === repairTask).approvedAt).not.toBeNull();
      expect(res.body.transitions.at(-1)).toMatchObject({ fromStatus: 'PENDING_APPROVAL', toStatus: 'APPROVED', actorName: 'recepA', reason: 'Aceptado por teléfono' });
      await transition('jefeA', id, { to: 'IN_PROGRESS' }).expect(201);
    });

    it('the mechanic only sees and works on their assigned work orders', async () => {
      await as('mecA').get(`/work-orders/${id}`).expect(404);
      expect((await as('mecA').get('/work-orders')).body.total).toBe(0);
      await as('jefeA').post(`/work-orders/${id}/assignments`, { employeeId: mechanicEmployee, taskId: repairTask }).expect(201);
      const dup = await as('jefeA').post(`/work-orders/${id}/assignments`, { employeeId: mechanicEmployee, taskId: repairTask }).expect(409);
      expect(dup.body.message).toBe('Ese trabajador ya está asignado a esa tarea');
      // Someone assigned to a task is not also assigned to the whole work order (nor the other way round).
      const whole = await as('jefeA').post(`/work-orders/${id}/assignments`, { employeeId: mechanicEmployee }).expect(409);
      expect(whole.body.message).toMatch(/ya está asignado a esta OT/);
      expect((await as('mecA').get('/work-orders')).body.total).toBe(1);
      await as('mec2A').get(`/work-orders/${id}`).expect(404);
      await as('mec2A').patch(`/work-orders/${id}/tasks/${repairTask}`, { status: 'IN_PROGRESS' }).expect(404);

      await as('mecA').patch(`/work-orders/${id}/tasks/${repairTask}`, { description: 'otra cosa' }).expect(403);
      await as('mecA').patch(`/work-orders/${id}/tasks/${repairTask}`, { status: 'IN_PROGRESS' }).expect(200);
      await transition('mecA', id, { to: 'ON_HOLD' }).expect(400);
      const hold = await transition('mecA', id, { to: 'ON_HOLD', holdReason: 'PARTS', reason: 'Falta pastilla' }).expect(201);
      expect(hold.body).toMatchObject({ status: 'ON_HOLD', holdReason: 'PARTS' });
      await transition('mecA', id, { to: 'IN_PROGRESS' }).expect(201);
      await transition('mecA', id, { to: 'QUALITY_CHECK' }).expect(403);
    });

    it('a change of scope asks for a new approval before working on it', async () => {
      const res = await as('jefeA').post(`/work-orders/${id}/tasks`, { description: 'Cambiar discos' }).expect(201);
      const extra = res.body.tasks[2].id;
      await as('jefeA').patch(`/work-orders/${id}/tasks/${extra}`, { status: 'IN_PROGRESS' }).expect(409);
      await transition('jefeA', id, { to: 'PENDING_APPROVAL' }).expect(400);
      await transition('jefeA', id, { to: 'PENDING_APPROVAL', reason: 'Discos bajo mínimo' }).expect(201);
      await transition('recepA', id, { to: 'APPROVED' }).expect(201);
      await transition('jefeA', id, { to: 'IN_PROGRESS' }).expect(201);
      await as('jefeA').patch(`/work-orders/${id}/tasks/${extra}`, { status: 'DONE' }).expect(200);
    });

    it('it neither moves to quality control nor completes with pending tasks; reopening keeps the history', async () => {
      await transition('jefeA', id, { to: 'QUALITY_CHECK' }).expect(409);
      await as('mecA').patch(`/work-orders/${id}/tasks/${repairTask}`, { status: 'DONE' }).expect(200);
      await transition('jefeA', id, { to: 'QUALITY_CHECK' }).expect(201);
      await as('jefeA').post(`/work-orders/${id}/tasks`, { description: 'x' }).expect(409);
      await transition('jefeA', id, { to: 'IN_PROGRESS' }).expect(400);
      await transition('jefeA', id, { to: 'IN_PROGRESS', reason: 'Sigue chirriando' }).expect(201);
      await transition('jefeA', id, { to: 'QUALITY_CHECK' }).expect(201);
      await transition('jefeA', id, { to: 'COMPLETED' }).expect(201);
      await transition('jefeA', id, { to: 'DELIVERED' }).expect(403);
      const delivered = await transition('recepA', id, { to: 'DELIVERED' }).expect(201);
      expect(delivered.body.closedAt).not.toBeNull();
      expect(delivered.body.transitions.map((t: { toStatus: string }) => t.toStatus)).toEqual([
        'DRAFT', 'DIAGNOSIS', 'PENDING_APPROVAL', 'APPROVED', 'IN_PROGRESS', 'ON_HOLD', 'IN_PROGRESS',
        'PENDING_APPROVAL', 'APPROVED', 'IN_PROGRESS', 'QUALITY_CHECK', 'IN_PROGRESS', 'QUALITY_CHECK', 'COMPLETED', 'DELIVERED',
      ]);
      await transition('jefeA', id, { to: 'CANCELLED', reason: 'x' }).expect(409);
      await as('jefeA').post(`/work-orders/${id}/assignments`, { employeeId: otherEmployee }).expect(409);
    });

    it('cancelling requires a reason and closes the work order', async () => {
      const wo = (await as('recepA').post('/work-orders', { vehicleId: vehicleA, complaint: 'Anular' }).expect(201)).body;
      await transition('jefeA', wo.id, { to: 'CANCELLED' }).expect(400);
      const res = await transition('jefeA', wo.id, { to: 'CANCELLED', reason: 'Cliente no viene' }).expect(201);
      expect(res.body).toMatchObject({ status: 'CANCELLED', holdReason: null });
      expect(res.body.closedAt).not.toBeNull();
    });

    it('promised date, late ones, by mechanic and who is on it now', async () => {
      const order = async (promisedAt: string | null) =>
        (await as('recepA').post('/work-orders', { vehicleId: vehicleA, complaint: 'Prometida', promisedAt }).expect(201)).body;
      const late = await order('2020-01-02T17:00:00Z');
      const soon = await order('2099-01-02T17:00:00Z');
      const never = await order(null);
      expect([late.late, soon.late, never.late]).toEqual([true, false, false]);
      const ids = async (query: string, who = 'jefeA') => (await as(who).get(`/work-orders?pageSize=100&${query}`).expect(200)).body.items.map((w: { id: string }) => w.id);

      expect(await ids('late=true')).toEqual([late.id]);
      const byDate = await ids('open=true&sort=promised&dir=asc');
      expect(byDate.slice(0, 2)).toEqual([late.id, soon.id]);
      expect((await ids('open=true&sort=promised&dir=desc')).slice(0, 2)).toEqual([soon.id, late.id]); // without a date, always last

      await as('jefeA').post(`/work-orders/${late.id}/assignments`, { employeeId: mechanicEmployee }).expect(201);
      expect(await ids(`late=true&employeeId=${mechanicEmployee}`)).toEqual([late.id]);
      expect(await ids('late=true&employeeId=none')).toEqual([]);
      expect(await ids('open=true&employeeId=none')).toEqual(expect.arrayContaining([soon.id, never.id]));

      await f.prisma.workSession.create({ data: { organizationId: f.orgs.A, workOrderId: late.id, employeeId: mechanicEmployee, startedAt: new Date(), costRateSnapshot: '20.00', startedByUserId: (await f.prisma.membership.findUniqueOrThrow({ where: { id: f.memberships.mecA } })).userId } });
      const row = async (who: string) => (await as(who).get('/work-orders?late=true').expect(200)).body.items[0];
      expect(await row('jefeA')).toMatchObject({ team: ['M1'], workingNow: ['M1'] });
      expect(await row('recepA')).toMatchObject({ team: ['M1'], workingNow: [] }); // does not see other people's times

      await f.prisma.workSession.deleteMany({ where: { workOrderId: late.id } });
      expect((await as('jefeA').patch(`/work-orders/${late.id}`, { promisedAt: null }).expect(200)).body).toMatchObject({ promisedAt: null, late: false });
      expect(await ids('late=true')).toEqual([]);
    });

    it('what was completed over 7 days ago leaves the open ones and is counted apart, without getting lost when searching', async () => {
      const finished = async (days: number) => {
        const { id } = (await as('recepA').post('/work-orders', { vehicleId: vehicleA, complaint: 'Acabada' }).expect(201)).body;
        const at = new Date(Date.now() - days * 86_400_000);
        await f.prisma.workOrder.update({ where: { id }, data: { status: 'COMPLETED', openedAt: at } });
        await f.prisma.workOrderTransition.create({ data: { organizationId: f.orgs.A, workOrderId: id, toStatus: 'COMPLETED', at, actorUserId: (await f.prisma.membership.findUniqueOrThrow({ where: { id: f.memberships.jefeA } })).userId } });
        return id as string;
      };
      const [fresh, old] = [await finished(6), await finished(8)];
      const ids = async (query: string) => (await as('jefeA').get(`/work-orders?pageSize=100&${query}`).expect(200)).body.items.map((w: { id: string }) => w.id);
      const recent = await ids('open=true&finished=recent');
      expect(recent).toContain(fresh);
      expect(recent).not.toContain(old);
      expect(await ids('finished=older')).toEqual([old]);
      expect(await ids('open=true')).toEqual(expect.arrayContaining([fresh, old]));
      // What is not completed does not expire, however old.
      const working = (await as('recepA').post('/work-orders', { vehicleId: vehicleA, complaint: 'Larga' }).expect(201)).body.id;
      await f.prisma.workOrder.update({ where: { id: working }, data: { openedAt: new Date('2020-01-01') } });
      expect(await ids('open=true&finished=recent')).toContain(working);
      // Reopened and completed again, it counts from the last time.
      await f.prisma.workOrderTransition.create({ data: { organizationId: f.orgs.A, workOrderId: old, toStatus: 'COMPLETED', actorUserId: (await f.prisma.membership.findUniqueOrThrow({ where: { id: f.memberships.jefeA } })).userId } });
      expect(await ids('finished=older')).toEqual([]);
    });

    it('isolation between workshops and read permissions', async () => {
      await as('adminB').get(`/work-orders/${id}`).expect(404);
      await as('adminB').post(`/work-orders/${id}/transitions`, { to: 'CANCELLED', reason: 'x' }).expect(404);
      await as('adminB').post('/work-orders', { vehicleId: vehicleA, complaint: 'x' }).expect(404);
      await as('jefeA').post('/work-orders', { vehicleId: vehicleB, complaint: 'x' }).expect(404);
      expect((await as('adminB').get('/work-orders')).body.total).toBe(0);
      await as('contaA').get(`/work-orders/${id}`).expect(200);
      await as('contaA').post('/work-orders', { vehicleId: vehicleA, complaint: 'x' }).expect(403);
      // Search by plate or number.
      expect((await as('jefeA').get('/work-orders?q=OT-00001')).body.items[0].id).toBe(id);
      // Inputs the database does not accept: empty search or 400, never 500.
      await as('jefeA').get('/work-orders?q=99999999999').expect(200);
      await as('jefeA').get('/work-orders?q=%00').expect(400);
      expect((await as('jefeA').get('/work-orders?q=1234-bcd&open=true')).body.items.every((w: { status: string }) => w.status !== 'DELIVERED')).toBe(true);
    });
  });

  describe('reception in a single step', () => {
    const receive = (who: string, body: object) => as(who).post('/work-orders/reception', { complaint: 'Ruido', ...body });
    const car = (plate: string) => ({ plate, make: 'Seat', model: 'Ibiza' });

    it('creates customer, vehicle and work order, and leaves nothing half done if something fails', async () => {
      const order = (await receive('recepA', { vehicle: car('5555 rcp'), customer: { name: 'Nuevo Recepción', phone: '600000000' }, odometerIn: 1200 }).expect(201)).body;
      expect(order).toMatchObject({ plate: '5555RCP', customerName: 'Nuevo Recepción', status: 'DRAFT', complaint: 'Ruido', odometerIn: 1200 });
      expect(await f.prisma.vehicle.findUnique({ where: { id: order.vehicleId } })).toMatchObject({ customerId: order.customerId, odometer: 1200 });

      // The plate already exists: 409, and the new customer is not kept either.
      await receive('recepA', { vehicle: car('5555RCP'), customer: { name: 'No debe quedar' } }).expect(409);
      expect(await f.prisma.customer.count({ where: { organizationId: f.orgs.A, name: 'No debe quedar' } })).toBe(0);
    });

    it('receives a known vehicle, gives it a customer if it has none and does not change the one it has', async () => {
      const [mine, other] = await Promise.all(['Dueño', 'Otro'].map(async (name) => (await as('recepA').post('/customers', { name }).expect(201)).body.id as string));
      const vehicleId = (await as('recepA').post('/vehicles', car('5556RCP')).expect(201)).body.id;
      await receive('recepA', { vehicleId }).expect(409);
      expect((await receive('recepA', { vehicleId, customerId: mine }).expect(201)).body).toMatchObject({ vehicleId, customerId: mine });
      expect((await receive('recepA', { vehicleId }).expect(201)).body.customerId).toBe(mine);
      await receive('recepA', { vehicleId, customerId: other }).expect(409);
      await receive('recepA', { vehicleId, customer: { name: 'Otro más' } }).expect(409);
    });

    it('accepts a machine by its serial number and validates what is missing', async () => {
      const machine = { kind: 'MACHINE', vin: 'rcp-77', make: 'Heli', model: 'CPD15' };
      expect((await receive('recepA', { vehicle: machine, customer: { name: 'Cliente máquina' } }).expect(201)).body).toMatchObject({ plate: null, serial: 'RCP-77' });
      await receive('recepA', { vehicle: { make: 'Seat', model: 'Ibiza' }, customer: { name: 'X' } }).expect(400);
      await receive('recepA', { vehicle: car('5557RCP') }).expect(400);
      await receive('recepA', { customer: { name: 'X' } }).expect(400);
      await receive('recepA', { vehicleId: vehicleA, vehicle: car('5557RCP') }).expect(400);
    });

    it('respects permissions and workshops', async () => {
      await receive('mecA', { vehicleId: vehicleA }).expect(403);
      // The workshop manager creates vehicles, but not customers.
      await receive('jefeA', { vehicle: car('5558RCP'), customer: { name: 'X' } }).expect(403);
      await receive('adminB', { vehicleId: vehicleA }).expect(404);
      const customerId = (await as('recepA').post('/customers', { name: 'Del taller A' }).expect(201)).body.id;
      await receive('adminB', { vehicle: car('5558RCP'), customerId }).expect(404);
      expect((await receive('jefeA', { vehicle: car('5558RCP'), customerId }).expect(201)).body.customerId).toBe(customerId);
    });
  });
});
