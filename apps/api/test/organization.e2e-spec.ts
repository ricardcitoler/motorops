import { readFileSync } from 'node:fs';
import { renderInvoicePdf } from '../src/billing/invoice-pdf.js';
import { createTenantFixture } from './fixtures.js';

describe('Workshop settings (e2e)', () => {
  let f: Awaited<ReturnType<typeof createTenantFixture>>;
  const cookies: Record<string, string> = {};

  beforeAll(async () => {
    f = await createTenantFixture({ adminA: [['A', 'ADMIN']], jefeA: [['A', 'WORKSHOP_MANAGER']], adminB: [['B', 'ADMIN']] });
    for (const name of ['adminA', 'jefeA', 'adminB']) cookies[name] = await f.login(name);
  });
  afterAll(() => f.cleanup());

  const get = (name: string, url = '/organization') => f.http().get(`/api/v1${url}`).set('Cookie', cookies[name]);
  const patch = (name: string, body: object) => f.http().patch('/api/v1/organization').set('Cookie', cookies[name]).send(body);

  it('only the administrator, and only in their workshop', async () => {
    await get('jefeA').expect(403);
    await patch('jefeA', { laborRate: '10' }).expect(403);
    const other = (await get('adminB').expect(200)).body;
    const saved = (await patch('adminA', { legalName: 'Taller A S.L.', taxId: 'b-12345678', laborRate: '52.5', defaultTaxRate: '10', paymentTermsDays: '15' }).expect(200)).body;
    expect(saved).toMatchObject({ legalName: 'Taller A S.L.', taxId: 'B12345678', laborRate: '52.50', defaultTaxRate: '10', paymentTermsDays: 15 });
    expect((await get('adminB').expect(200)).body).toEqual(other);
  });

  it('rejects invalid values and records what changes', async () => {
    await patch('adminA', { timezone: 'Marte/Olimpo' }).expect(400);
    await patch('adminA', { name: '' }).expect(400);
    await patch('adminA', { defaultTaxRate: '101' }).expect(400);
    await patch('adminA', { laborRate: '60' }).expect(200);
    const [last] = (await get('adminA', '/audit-events').expect(200)).body.items;
    expect(last).toMatchObject({ action: 'settings.update', before: { laborRate: '52.50' }, after: { laborRate: '60.00' } });
  });

  it("the administrator sees the backups' status, and is warned if there is no recent one", async () => {
    const before = await f.prisma.backupStatus.findUnique({ where: { id: 1 } });
    const set = (data: { lastOkAt: Date | null; lastErrorAt: Date | null; folder?: string; program?: string; button?: boolean }) => f.prisma.backupStatus.upsert({ where: { id: 1 }, create: data, update: data });
    const hoursAgo = (h: number) => new Date(Date.now() - h * 3_600_000);
    try {
      await f.prisma.backupStatus.deleteMany();
      await get('jefeA', '/organization/backups').expect(403);
      expect((await get('adminA', '/organization/backups').expect(200)).body).toMatchObject({ installed: false, late: false });
      await set({ lastOkAt: hoursAgo(20), lastErrorAt: null });
      expect((await get('adminA', '/organization/backups')).body).toMatchObject({ installed: true, late: false, folder: null });
      await set({ lastOkAt: hoursAgo(20), lastErrorAt: null, folder: 'D:/copias' });
      expect((await get('adminA', '/organization/backups')).body).toMatchObject({ folder: 'D:/copias', program: null, button: false });
      await set({ lastOkAt: hoursAgo(20), lastErrorAt: null, program: 'C:\\MotorOps', button: true });
      expect((await get('adminA', '/organization/backups')).body).toMatchObject({ program: 'C:\\MotorOps', button: true });
      await set({ lastOkAt: hoursAgo(49), lastErrorAt: hoursAgo(1) });
      expect((await get('adminA', '/organization/backups')).body.late).toBe(true);
      await set({ lastOkAt: null, lastErrorAt: hoursAgo(1) });
      expect((await get('adminA', '/organization/backups')).body.late).toBe(true);
    } finally {
      await f.prisma.backupStatus.deleteMany();
      if (before) await f.prisma.backupStatus.create({ data: before });
    }
  });

  it('the logo is changed by whoever manages settings, the whole workshop sees it and it appears on documents', async () => {
    const jpeg = readFileSync(new URL('./logo.jpg', import.meta.url));
    const put = (name: string, file: Buffer) => f.http().put('/api/v1/organization/logo').set('Cookie', cookies[name]).attach('file', file, 'logo.jpg');
    await get('jefeA', '/organization/logo').expect(404);
    expect((await get('jefeA', '/me').expect(200)).body.organization.logo).toBeNull();
    await put('jefeA', jpeg).expect(403);
    await put('adminA', Buffer.from('<svg onload="alert(1)"/>')).expect(422);
    await put('adminA', Buffer.concat([jpeg.subarray(0, 4), Buffer.from('<script>alert(1)</script>')])).expect(422);
    await put('adminA', Buffer.concat([jpeg, Buffer.alloc(1024 * 1024)])).expect(413);
    await put('adminA', jpeg).expect(204);

    const file = await get('jefeA', '/organization/logo').expect(200);
    expect(file.headers['content-type']).toBe('image/jpeg');
    expect(Buffer.compare(file.body, jpeg)).toBe(0);
    expect((await get('jefeA', '/me').expect(200)).body.organization.logo).toMatch(/^\d+$/);
    await get('adminB', '/organization/logo').expect(404);

    // A document with a logo is generated without failing.
    const party = { name: 'X', taxId: null, address: null, email: null };
    const pdf = await renderInvoicePdf({ code: 'F-1', logo: jpeg, issuedAt: new Date(), dueDate: new Date(), timeZone: 'Europe/Madrid', issuer: party, recipient: party, reference: '', rectifies: null, lines: [] });
    expect(pdf.includes('/Subtype /Image')).toBe(true);

    const remove = (name: string) => f.http().delete('/api/v1/organization/logo').set('Cookie', cookies[name]);
    await remove('jefeA').expect(403);
    await remove('adminA').expect(204);
    await get('jefeA', '/organization/logo').expect(404);
  });
});
