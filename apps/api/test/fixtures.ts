import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test, type TestingModuleBuilder } from '@nestjs/testing';
import { PasswordHasher } from '@nestjs/authentication';
import { createPrismaClient, type Role } from '@motorops/db';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/setup.js';

/**
 * Two workshops (A and B) with users per role, created with a random suffix and
 * deleted at the end, so that tests do not depend on the seed.
 */
export async function createTenantFixture(members: Record<string, [ 'A' | 'B', Role ][]>, override: (b: TestingModuleBuilder) => TestingModuleBuilder = (b) => b) {
  const run = randomUUID().slice(0, 8);
  const password = 'test-password';
  const hasher = new PasswordHasher({ logN: 10 });
  const prisma = createPrismaClient();
  const email = (name: string) => `${name}-${run}@tests.motorops.test`.toLowerCase();

  const orgs = {
    A: (await prisma.organization.create({ data: { name: `Test A ${run}`, taxId: 'B00000000' } })).id,
    B: (await prisma.organization.create({ data: { name: `Test B ${run}`, taxId: 'B00000009' } })).id,
  };
  const passwordHash = await hasher.hash(password);
  const memberships: Record<string, string> = {};
  for (const [name, roles] of Object.entries(members)) {
    const user = await prisma.user.create({
      data: {
        email: email(name),
        name,
        passwordHash,
        memberships: { create: roles.map(([org, role]) => ({ organizationId: orgs[org], role })) },
      },
      include: { memberships: true },
    });
    memberships[name] = user.memberships[0].id;
  }

  const moduleRef = await override(Test.createTestingModule({ imports: [AppModule] }).overrideProvider(PasswordHasher).useValue(hasher)).compile();
  const app: INestApplication = configureApp(moduleRef.createNestApplication({ rawBody: true }));
  await app.init();
  const http = () => request(app.getHttpServer());

  return {
    app,
    orgs,
    memberships,
    /** Test email with the suffix that cleanup() deletes. */
    email,
    prisma,
    http,
    async login(name: string) {
      const res = await http().post('/api/v1/auth/login').send({ email: email(name), password }).expect(204);
      return res.headers['set-cookie'][0].split(';')[0] as string;
    },
    async cleanup() {
      await app.close();
      const where = { organizationId: { in: Object.values(orgs) } };
      // Returns before their consumptions (reference to the original one), and all before the invoices that made them.
      await prisma.stockMovement.deleteMany({ where: { ...where, referenceId: { not: null } } });
      await prisma.stockMovement.deleteMany({ where });
      // Issued invoices are immutable (trigger): test cleanup sets motorops.allow_purge in its transaction.
      await prisma.$transaction([
        prisma.$executeRaw`SELECT set_config('motorops.allow_purge', 'on', true)`,
        prisma.billingRecord.deleteMany({ where }),
        prisma.workOrderSignature.deleteMany({ where }),
        prisma.machineInterventionSignature.deleteMany({ where }),
        // Photos point to the handovers, and signed ones can only be deleted here.
        prisma.attachment.deleteMany({ where }),
        prisma.fleetHandover.deleteMany({ where }),
        prisma.machineReview.deleteMany({ where }),
        prisma.messageDelivery.deleteMany({ where }),
        prisma.machineOffer.deleteMany({ where }),
        prisma.broadcast.deleteMany({ where }),
        prisma.payment.deleteMany({ where }),
        prisma.documentLine.deleteMany({ where }),
        prisma.invoice.deleteMany({ where: { ...where, rectifiesId: { not: null } } }),
        prisma.invoice.deleteMany({ where }),
        prisma.quote.deleteMany({ where }),
        prisma.invoiceSeries.deleteMany({ where }),
      ]);
      await prisma.supplierPayment.deleteMany({ where });
      await prisma.supplierInvoice.deleteMany({ where });
      await prisma.deliveryNote.deleteMany({ where });
      await prisma.purchaseOrderLine.deleteMany({ where });
      await prisma.purchaseOrder.deleteMany({ where });
      await prisma.reservation.deleteMany({ where });
      await prisma.stockBalance.deleteMany({ where });
      // Interventions point to parts and employees (Restrict): they go before them.
      await prisma.machineIntervention.deleteMany({ where });
      await prisma.jobTemplate.deleteMany({ where });
      // Parts point to their usual supplier (Restrict): they go before the suppliers.
      await prisma.product.deleteMany({ where });
      await prisma.supplier.deleteMany({ where });
      await prisma.fleetContract.deleteMany({ where });
      await prisma.machine.deleteMany({ where });
      await prisma.auditEvent.deleteMany({ where });
      await prisma.workSession.deleteMany({ where });
      await prisma.attendanceBreak.deleteMany({ where });
      await prisma.attendance.deleteMany({ where });
      await prisma.shift.deleteMany({ where });
      await prisma.absence.deleteMany({ where });
      await prisma.courtesyLoan.deleteMany({ where });
      await prisma.courtesyVehicle.deleteMany({ where });
      await prisma.inspection.deleteMany({ where });
      await prisma.workOrderTransition.deleteMany({ where });
      await prisma.assignment.deleteMany({ where });
      await prisma.workTask.deleteMany({ where });
      await prisma.workOrder.deleteMany({ where });
      await prisma.appointment.deleteMany({ where });
      await prisma.bookingRequest.deleteMany({ where });
      await prisma.lift.deleteMany({ where });
      await prisma.calendarEvent.deleteMany({ where });
      await prisma.vehicle.deleteMany({ where });
      await prisma.employee.deleteMany({ where });
      await prisma.customer.deleteMany({ where });
      await prisma.notificationRule.deleteMany({ where });
      await prisma.messageTemplate.deleteMany({ where });
      await prisma.dashboard.deleteMany({ where });
      await prisma.catalogNote.deleteMany({ where });
      await prisma.catalogModel.deleteMany({ where });
      await prisma.aiSettings.deleteMany({ where });
      await prisma.membership.deleteMany({ where });
      await prisma.customRole.deleteMany({ where });
      await prisma.user.deleteMany({ where: { email: { endsWith: `-${run}@tests.motorops.test` } } });
      await prisma.organization.deleteMany({ where: { id: { in: Object.values(orgs) } } });
      await prisma.$disconnect();
    },
  };
}
