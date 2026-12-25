import { randomUUID } from 'node:crypto';
import { createTenantFixture } from './fixtures.js';

describe('Shifts, clock-ins and sessions (e2e)', () => {
  let f: Awaited<ReturnType<typeof createTenantFixture>>;
  const cookies: Record<string, string> = {};
  let wo: string;
  let diagTask: string;
  let repairTask: string;
  let m1: string;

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

    const employee = (code: string, membershipId: string) =>
      f.prisma.employee.create({ data: { organizationId: f.orgs.A, code, name: code, hourlyCost: '20.00', membershipId } });
    m1 = (await employee('M1', f.memberships.mecA)).id;
    await employee('M2', f.memberships.mec2A);

    const customer = (await as('recepA').post('/customers', { name: 'Cliente tiempos' }).expect(201)).body.id;
    const vehicle = (await as('recepA').post('/vehicles', { customerId: customer, plate: '5555TMP', make: 'Ford', model: 'Focus' }).expect(201)).body.id;
    wo = (await as('recepA').post('/work-orders', { vehicleId: vehicle, complaint: 'Tiempos' }).expect(201)).body.id;
    await as('recepA').post(`/work-orders/${wo}/transitions`, { to: 'DIAGNOSIS' }).expect(201);
    diagTask = (await as('jefeA').post(`/work-orders/${wo}/tasks`, { description: 'Diagnosis', billable: false }).expect(201)).body.tasks[0].id;
    repairTask = (await as('jefeA').post(`/work-orders/${wo}/tasks`, { description: 'Reparar' }).expect(201)).body.tasks[1].id;
    await as('jefeA').post(`/work-orders/${wo}/assignments`, { employeeId: m1 }).expect(201);
  });

  afterAll(() => f.cleanup());

  const as = (name: string) => ({
    get: (url: string) => f.http().get(`/api/v1${url}`).set('Cookie', cookies[name]),
    post: (url: string, body: object = {}) => f.http().post(`/api/v1${url}`).set('Cookie', cookies[name]).send(body),
    patch: (url: string, body: object) => f.http().patch(`/api/v1${url}`).set('Cookie', cookies[name]).send(body),
    delete: (url: string) => f.http().delete(`/api/v1${url}`).set('Cookie', cookies[name]),
  });
  const range = '?from=2000-01-01T00:00:00Z&to=2000-01-31T00:00:00Z';
  const recent = () => {
    const now = Date.now();
    return `?from=${new Date(now - 86_400_000).toISOString()}&to=${new Date(now + 86_400_000).toISOString()}`;
  };

  it('without an employee record there is no clocking in', async () => {
    expect((await as('recepA').get('/workday').expect(200)).body.employee).toBeNull();
    await as('recepA').post('/attendance/clock-in').expect(409);
  });

  it('one must clock in before working; under diagnosis only the non-billable task', async () => {
    await as('mecA').post('/work-sessions/start', { workOrderId: wo, taskId: diagTask }).expect(409);
    await as('mecA').post('/attendance/clock-in').expect(201);
    await as('mecA').post('/attendance/clock-in').expect(409);
    await as('mecA').post('/work-sessions/start', { workOrderId: wo, taskId: repairTask }).expect(409);
    const session = await as('mecA').post('/work-sessions/start', { workOrderId: wo, taskId: diagTask }).expect(201);
    expect(session.body).toMatchObject({ taskDescription: 'Diagnosis', endedAt: null, costRate: null });
    const day = (await as('mecA').get('/workday').expect(200)).body;
    expect(day.activeSession.id).toBe(session.body.id);
    expect(day.workOrders[0].tasks.find((t: { id: string }) => t.id === diagTask).status).toBe('IN_PROGRESS');
    await as('mecA').post(`/work-sessions/${session.body.id}/stop`, { reason: 'PAUSE' }).expect(201);
  });

  it('two simultaneous starts leave a single active session', async () => {
    const res = await Promise.all([1, 2, 3].map(() => as('mecA').post('/work-sessions/start', { workOrderId: wo, taskId: diagTask })));
    expect(res.map((r) => r.status).sort((a, b) => a - b)).toEqual([201, 409, 409]);
    const active = await f.prisma.workSession.count({ where: { employeeId: m1, endedAt: null } });
    expect(active).toBe(1);
  });

  it('time is not logged on a work order that is not theirs', async () => {
    await as('mec2A').post('/attendance/clock-in').expect(201);
    await as('mec2A').post('/work-sessions/start', { workOrderId: wo, taskId: diagTask }).expect(404);
    await as('mec2A').get(`/work-sessions${recent()}&employeeId=${m1}`).expect(403);
  });

  it('clocking out or taking a break with an active session asks for confirmation and closes it', async () => {
    const out = await as('mecA').post('/attendance/clock-out').expect(409);
    expect(out.body.code).toBe('ACTIVE_SESSION');
    const day = (await as('mecA').post('/attendance/clock-out', { confirm: true }).expect(201)).body;
    expect(day.activeSession).toBeNull();
    expect(day.attendance.clockOut).not.toBeNull();
    expect(day.todaySessions.at(-1).closingReason).toBe('CLOCK_OUT');

    await as('mecA').post('/attendance/clock-in').expect(201);
    await as('mecA').post('/work-sessions/start', { workOrderId: wo, taskId: diagTask }).expect(201);
    await as('mecA').post('/attendance/break-start').expect(409);
    await as('mecA').post('/attendance/break-start', { confirm: true }).expect(201);
    await as('mecA').post('/work-sessions/start', { workOrderId: wo, taskId: diagTask }).expect(409);
    await as('mecA').post('/attendance/break-end').expect(201);
    await as('mecA').post('/attendance/break-end').expect(409);
    const s = await as('mecA').post('/work-sessions/start', { workOrderId: wo, taskId: diagTask }).expect(201);
    await as('mecA').post(`/work-sessions/${s.body.id}/stop`, { reason: 'TASK_DONE' }).expect(201);
    const task = await f.prisma.workTask.findUniqueOrThrow({ where: { id: diagTask } });
    expect(task.status).toBe('DONE');
  });

  it("the work order's statuses stop the sessions and do not allow closing it with open ones", async () => {
    await as('jefeA').post(`/work-orders/${wo}/transitions`, { to: 'PENDING_APPROVAL' }).expect(201);
    await as('recepA').post(`/work-orders/${wo}/transitions`, { to: 'APPROVED' }).expect(201);
    await as('jefeA').post(`/work-orders/${wo}/transitions`, { to: 'IN_PROGRESS' }).expect(201);

    const s = await as('mecA').post('/work-sessions/start', { workOrderId: wo, taskId: repairTask }).expect(201);
    await as('jefeA').post(`/work-orders/${wo}/transitions`, { to: 'ON_HOLD', holdReason: 'PARTS' }).expect(201);
    const closed = await f.prisma.workSession.findUniqueOrThrow({ where: { id: s.body.id } });
    expect(closed.closingReason).toBe('WORK_ORDER_ON_HOLD');
    await as('mecA').post('/work-sessions/start', { workOrderId: wo, taskId: repairTask }).expect(409);

    await as('mecA').post(`/work-orders/${wo}/transitions`, { to: 'IN_PROGRESS' }).expect(201);
    await as('mecA').post('/work-sessions/start', { workOrderId: wo }).expect(201);
    await as('jefeA').post(`/work-orders/${wo}/transitions`, { to: 'CANCELLED', reason: 'x' }).expect(409);
  });

  it('costs only for authorised roles and isolation between workshops', async () => {
    const mine = (await as('mecA').get(`/work-sessions${recent()}`).expect(200)).body;
    expect(mine.length).toBeGreaterThan(0);
    expect(mine.every((s: { costRate: string | null }) => s.costRate === null)).toBe(true);
    expect((await as('jefeA').get(`/work-sessions${recent()}&employeeId=${m1}`)).body[0].costRate).toBeNull();
    expect((await as('contaA').get(`/work-sessions${recent()}&employeeId=${m1}`)).body[0].costRate).toBe('20.00');
    expect((await as('adminB').get(`/work-sessions${recent()}&employeeId=${m1}`).expect(200)).body).toEqual([]);
    expect((await as('adminB').get(`/attendance${recent()}`).expect(200)).body).toEqual([]);
  });

  it('correcting requires permission and a reason, stores the previous values and does not allow overlaps', async () => {
    const [first, second] = (await as('jefeA').get(`/work-sessions${recent()}&employeeId=${m1}`)).body;
    await as('recepA').patch(`/work-sessions/${first.id}`, { startedAt: first.startedAt, reason: 'xxx' }).expect(403);
    await as('mecA').patch(`/work-sessions/${first.id}`, { startedAt: first.startedAt, reason: 'xxx' }).expect(403);
    await as('jefeA').patch(`/work-sessions/${first.id}`, { startedAt: first.startedAt }).expect(400);
    // Extending the first one until it overlaps the second: the exclusion constraint prevents it.
    await as('jefeA')
      .patch(`/work-sessions/${first.id}`, { endedAt: new Date(Date.parse(second.startedAt) + 1000).toISOString(), reason: 'Se olvidó parar' })
      .expect(409);
    const earlier = new Date(Date.parse(first.startedAt) - 15 * 60_000).toISOString();
    const res = await as('jefeA').patch(`/work-sessions/${first.id}`, { startedAt: earlier, reason: 'Empezó antes de fichar en la app' }).expect(200);
    expect(res.body.startedAt).toBe(earlier);
    const corrections = (await as('jefeA').get(`/time-corrections${recent()}`).expect(200)).body;
    expect(corrections[0]).toMatchObject({
      resourceType: 'WorkSession',
      resourceId: first.id,
      actorName: 'jefeA',
      reason: 'Empezó antes de fichar en la app',
      before: { startedAt: first.startedAt },
      after: { startedAt: earlier },
    });
    await as('mecA').get(`/time-corrections${recent()}`).expect(403);
  });

  it('adds forgotten clock-ins and time by hand, with a reason, without overlaps or future times', async () => {
    const at = (time: string) => `2000-02-10T${time}:00Z`;
    const attendance = { employeeId: m1, clockIn: at('08:00'), clockOut: at('17:00'), breakStart: at('13:00'), breakEnd: at('14:00'), reason: 'Olvidó fichar' };
    await as('mecA').post('/attendance', attendance).expect(403);
    await as('adminB').post('/attendance', attendance).expect(404);
    await as('jefeA').post('/attendance', { ...attendance, breakEnd: at('18:00') }).expect(400);
    await as('jefeA').post('/attendance', { ...attendance, clockOut: new Date(Date.now() + 3_600_000).toISOString() }).expect(400);
    const created = (await as('jefeA').post('/attendance', attendance).expect(201)).body;
    expect(created).toMatchObject({ source: 'MANUAL', breaks: [{ startAt: new Date(at('13:00')).toISOString() }] });
    await as('jefeA').post('/attendance', { ...attendance, clockIn: at('16:00'), clockOut: at('19:00'), breakStart: undefined, breakEnd: undefined }).expect(409);

    const session = { employeeId: m1, workOrderId: wo, taskId: repairTask, startedAt: at('09:00'), endedAt: at('10:00'), reason: 'No lo imputó' };
    await as('mecA').post('/work-sessions', session).expect(403);
    await as('jefeA').post('/work-sessions', { ...session, taskId: m1 }).expect(404);
    await as('jefeA').post('/work-sessions', session).expect(201);
    await as('jefeA').post('/work-sessions', { ...session, startedAt: at('09:30'), endedAt: at('11:00') }).expect(409);
    const corrections = (await as('jefeA').get(`/time-corrections${recent()}`).expect(200)).body;
    expect(corrections[0]).toMatchObject({ resourceType: 'WorkSession', before: null, reason: 'No lo imputó' });
  });

  it('a session crossing midnight appears on both days with its real duration', async () => {
    const s = (await as('jefeA').get(`/work-sessions${recent()}&employeeId=${m1}`)).body.at(-1);
    // The session left open by the previous test is closed by a correction in January 2000, crossing midnight in Madrid.
    await as('jefeA')
      .patch(`/work-sessions/${s.id}`, { startedAt: '2000-01-10T22:00:00Z', endedAt: '2000-01-11T01:00:00Z', reason: 'Prueba de medianoche' })
      .expect(200);
    const day10 = (await as('jefeA').get(`/work-sessions?from=2000-01-09T23:00:00Z&to=2000-01-10T23:00:00Z&employeeId=${m1}`)).body;
    const day11 = (await as('jefeA').get(`/work-sessions?from=2000-01-10T23:00:00Z&to=2000-01-11T23:00:00Z&employeeId=${m1}`)).body;
    expect(day10.map((x: { id: string }) => x.id)).toEqual([s.id]);
    expect(day11.map((x: { id: string }) => x.id)).toEqual([s.id]);
    expect(day10[0].closingReason).toBe('CORRECTION');
    expect((await as('jefeA').get(`/work-sessions${range}`)).body).toHaveLength(1);
  });

  it('shifts: without overlaps, managed by the manager, and each one sees theirs', async () => {
    const shift = { employeeId: m1, startAt: '2027-03-01T07:00:00Z', endAt: '2027-03-01T15:00:00Z', plannedBreakMinutes: 30 };
    const created = await as('jefeA').post('/shifts', shift).expect(201);
    await as('jefeA').post('/shifts', { ...shift, startAt: '2027-03-01T14:00:00Z', endAt: '2027-03-01T18:00:00Z' }).expect(409);
    await as('mecA').post('/shifts', { ...shift, startAt: '2027-03-02T07:00:00Z', endAt: '2027-03-02T15:00:00Z' }).expect(403);
    const q = '?from=2027-03-01T00:00:00Z&to=2027-03-02T00:00:00Z';
    expect((await as('mecA').get(`/shifts${q}`).expect(200)).body).toHaveLength(1);
    expect((await as('mec2A').get(`/shifts${q}`).expect(200)).body).toHaveLength(0);
    await as('adminB').delete(`/shifts/${created.body.id}`).expect(404);
    await as('jefeA').delete(`/shifts/${created.body.id}`).expect(204);
  });

  it('a clock-in stored offline comes in with its time, only once, and stays in the corrections', async () => {
    const minutes = (n: number) => n * 60_000;
    const who = f.memberships.mec2A;
    const { id: employeeId } = await f.prisma.employee.findFirstOrThrow({ where: { membershipId: who } });
    await f.prisma.attendance.deleteMany({ where: { employeeId } });
    const rows = () => f.prisma.attendance.findMany({ where: { employeeId }, include: { breaks: true }, orderBy: { clockIn: 'asc' } });
    const near = (date: Date | null | undefined, ago: number) => expect(Math.abs(Date.now() - ago - date!.getTime())).toBeLessThan(10_000);

    const entry = { key: randomUUID(), agoMs: minutes(180) };
    // Three simultaneous sends of the same clock-in: the response was lost or two tabs are open.
    const res = await Promise.all([1, 2, 3].map(() => as('mec2A').post('/attendance/clock-in', entry)));
    expect(res.map((r) => r.status)).toEqual([201, 201, 201]);
    expect(await rows()).toHaveLength(1);
    near((await rows())[0].clockIn, minutes(180));

    await as('mec2A').post('/attendance/break-start', { key: randomUUID(), agoMs: minutes(120) }).expect(201);
    // Earlier than the last clock event: not possible. By a few seconds it is, which is how far two sends can cross.
    expect((await as('mec2A').post('/attendance/break-end', { key: randomUUID(), agoMs: minutes(150) }).expect(409)).body.message).toContain('anterior');
    const start = (await rows())[0].breaks[0].startAt;
    const end = { key: randomUUID(), agoMs: Date.now() - start.getTime() + 5_000 };
    await as('mec2A').post('/attendance/break-end', end).expect(201);
    expect((await rows())[0].breaks[0].endAt).toEqual(start);
    await as('mec2A').post('/attendance/clock-out', { key: randomUUID(), agoMs: minutes(30) }).expect(201);
    near((await rows())[0].clockOut, minutes(30));
    // Repeating the clock-in after having clocked out does not open another one either.
    await as('mec2A').post('/attendance/clock-in', entry).expect(201);
    expect(await rows()).toHaveLength(1);
    // A rejected one does not spend its key: it can be sent again.
    const again = randomUUID();
    await as('mec2A').post('/attendance/break-end', { key: again }).expect(409);
    await as('mec2A').post('/attendance/clock-in', { key: again }).expect(201);
    await as('mec2A').post('/attendance/clock-out', {}).expect(201);

    for (const agoMs of [-1, minutes(12 * 60 + 1)]) await as('mec2A').post('/attendance/clock-in', { key: randomUUID(), agoMs }).expect(400);
    const mine = new Set((await rows()).map((a) => a.id));
    const log = (await as('jefeA').get(`/time-corrections${recent()}`).expect(200)).body.filter((c: { resourceId: string }) => mine.has(c.resourceId));
    // Only those that arrived late.
    expect(log.map((c: { reason: string }) => c.reason.split(' sin conexión')[0]).sort()).toEqual(['Entrada', 'Fin del descanso', 'Inicio del descanso', 'Salida']);
  });
});
