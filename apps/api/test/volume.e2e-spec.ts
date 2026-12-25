import { createTenantFixture } from './fixtures.js';

/**
 * Screens that add up cannot fetch the rows: with more than 32,767 (PostgreSQL's parameter cap) Prisma can no longer
 * read their relations and the home page stopped opening.
 */
describe('Lots of data (e2e)', () => {
  const N = 33_000;
  // With the rest of the suite running at once they do not fit in the 5 s Prisma gives a transaction.
  const slow = { timeout: 60_000 };
  let f: Awaited<ReturnType<typeof createTenantFixture>>;
  let cookie: string;
  let customerId: string;
  const get = (url: string) => f.http().get(`/api/v1${url}`).set('Cookie', cookie);
  const period = `from=${new Date(Date.now() - 200 * 86_400_000).toISOString()}&to=${new Date(Date.now() + 86_400_000).toISOString()}`;

  beforeAll(async () => {
    f = await createTenantFixture({ adminA: [['A', 'ADMIN']] });
    cookie = await f.login('adminA');
    const organizationId = f.orgs.A;
    const { userId } = await f.prisma.membership.findUniqueOrThrow({ where: { id: f.memberships.adminA } });
    const customer = await f.prisma.customer.create({ data: { organizationId, name: 'Cliente con muchas facturas' } });
    customerId = customer.id;
    // A €121 invoice every few minutes for four months, one in ten half paid and the rest in full.
    await f.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT set_config('motorops.allow_purge', 'on', true)`;
      await tx.$executeRaw`
        INSERT INTO "Invoice" (id, "organizationId", "customerId", status, series, number, "issuedAt", "dueDate", subtotal, "taxTotal", total, issuer, recipient, pdf, "createdByUserId", "issuedByUserId", "updatedAt")
        SELECT gen_random_uuid(), ${organizationId}::uuid, ${customer.id}::uuid, 'ISSUED', 'VOL', n, now() - n * interval '5 minutes', now(), 100, 21, 121, '{}', '{}', '', ${userId}::uuid, ${userId}::uuid, now()
        FROM generate_series(1, ${N}::int) n`;
      await tx.$executeRaw`
        INSERT INTO "DocumentLine" (id, "organizationId", "invoiceId", position, kind, description, quantity, "unitPrice", "taxRate", net)
        SELECT gen_random_uuid(), "organizationId", id, 1, 'LABOR', 'Mano de obra', 1, 100, 21, 100 FROM "Invoice" WHERE "organizationId" = ${organizationId}::uuid`;
      await tx.$executeRaw`
        INSERT INTO "Payment" (id, "organizationId", "invoiceId", amount, method, "paidAt", "createdByUserId")
        SELECT gen_random_uuid(), "organizationId", id, CASE WHEN number % 10 = 0 THEN 60.5 ELSE 121 END, 'CASH', "issuedAt", ${userId}::uuid FROM "Invoice" WHERE "organizationId" = ${organizationId}::uuid`;
    }, slow);
    // What autovacuum does by itself in operation: without statistics, the planner believes the tables are empty.
    await f.prisma.$executeRaw`ANALYZE "Invoice", "DocumentLine", "Payment"`;
  }, 120_000);

  afterAll(async () => {
    const organizationId = f.orgs.A;
    await f.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT set_config('motorops.allow_purge', 'on', true)`;
      await tx.payment.deleteMany({ where: { organizationId } });
      await tx.documentLine.deleteMany({ where: { organizationId } });
      await tx.invoice.deleteMany({ where: { organizationId } });
    }, slow);
    await f.cleanup();
  }, 120_000);

  it('the home page adds up all the issued invoices', async () => {
    const { billing } = (await get(`/reports/overview?${period}`).expect(200)).body;
    expect(billing).toEqual({ invoicedNet: `${N * 100}.00`, invoiceCount: N, outstanding: `${(N / 10) * 60.5}.00`, outstandingCount: N / 10 });
  });

  it('so does analytics, and its buckets match the total', async () => {
    const { revenue } = (await get(`/analytics?${period}&bucket=month`).expect(200)).body;
    expect(revenue.invoicedNet.current).toBe(`${N * 100}.00`);
    expect(revenue.collected).toBe(`${N * 121 - (N / 10) * 60.5}.00`);
    expect(revenue.byBucket.reduce((s: number, b: { labor: string }) => s + Number(b.labor), 0)).toBe(N * 100);
  });

  it.each([
    '/invoices?pageSize=20',
    '/invoices?open=true&pageSize=20',
    '/invoices?open=false&pageSize=20',
    '/invoices/uninvoiced',
    '/search?q=muchas',
    '/customers?pageSize=20',
    '/customers/CLIENTE/account',
    '/reports/today',
    '/verifactu/chain',
    '/audit-events?pageSize=20',
  ])('%s answers', async (url) => {
    await get(url.replace('CLIENTE', customerId)).expect(200);
  });

  it("the accountant's file has every invoice and every payment, without repeats", async () => {
    const { issued, payments } = (await get(`/reports/advisor-export?${period}`).expect(200)).body as { issued: { code: string }[]; payments: unknown[] };
    expect([issued.length, new Set(issued.map((i) => i.code)).size, payments.length]).toEqual([N, N, N]);
  }, 60_000);

  it("the customer's account adds up everything they owe", async () => {
    expect((await get(`/customers/${customerId}/account`).expect(200)).body).toMatchObject({ pending: `${(N / 10) * 60.5}.00` });
  });
});
