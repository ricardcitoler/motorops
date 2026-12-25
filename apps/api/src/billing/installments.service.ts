import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { AuthenticationContext } from '@nestjs/authentication';
import { Prisma } from '@motorops/db';
import { dateInZone, dueInstallments, fleetContractCode, lineNet, type BillInstallmentInput, type InstallmentDto, type InstallmentPeriod } from '@motorops/shared';
import { fromDate, toDate } from '../database/dates.js';
import { PrismaService } from '../database/prisma.service.js';
import { DocumentLinesService } from './document-lines.service.js';

const contractInclude = {
  machine: { select: { code: true, make: true, model: true } },
  customer: { select: { name: true } },
  invoices: { where: { rectifiesId: null }, select: { periodStart: true, periodEnd: true } },
} as const satisfies Prisma.FleetContractInclude;
type ContractRow = Prisma.FleetContractGetPayload<{ include: typeof contractInclude }>;

const CONCEPT = { RENTAL: 'Alquiler', SALE: 'Venta', RENTING: 'Cuota de renting', LEASING: 'Cuota de leasing' } as const;
const dayText = (day: string) => day.split('-').reverse().join('/');

/**
 * Instalments of the machinery contracts: which periods are due to be invoiced (`dueInstallments`) and their draft invoice, which is
 * reviewed and issued like any other. With a finance company, it collects the instalments and they are not proposed. See docs/adr/0014.
 */
@Injectable()
export class InstallmentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auth: AuthenticationContext,
    private readonly lines: DocumentLinesService,
  ) {}

  private get user() {
    return this.auth.requireUser();
  }

  // ponytail: goes through every active and closed contract on each query; with thousands, store the next due date.
  async due(contractId?: string): Promise<InstallmentDto[]> {
    const { organizationId } = this.user;
    const [contracts, today] = await Promise.all([
      this.prisma.client.fleetContract.findMany({
        where: { organizationId, ...(contractId && { id: contractId }), status: { in: ['ACTIVE', 'CLOSED'] }, financeCompany: null },
        include: contractInclude,
        orderBy: { number: 'asc' },
      }),
      this.today(),
    ]);
    return contracts.flatMap((c) => duePeriods(c, today).map((p) => installmentDto(c, p))).sort((a, b) => a.start.localeCompare(b.start));
  }

  /** Draft invoice of an instalment. Returns its id. */
  async bill({ contractId, start }: BillInstallmentInput) {
    const { organizationId, id: createdByUserId } = this.user;
    const today = await this.today();
    const id = await this.prisma.client.$transaction(async (tx) => {
      // Locks the contract: the instalment is computed with what has already been invoiced and without its dates changing at the same time.
      await tx.$queryRaw`SELECT 1 FROM "FleetContract" WHERE "organizationId" = ${organizationId}::uuid AND id = ${contractId}::uuid FOR UPDATE`;
      const contract = await tx.fleetContract.findUnique({ where: { organizationId_id: { organizationId, id: contractId } }, include: contractInclude });
      if (!contract) throw new NotFoundException('Contract not found');
      const billable = (contract.status === 'ACTIVE' || contract.status === 'CLOSED') && !contract.financeCompany;
      const period = billable ? duePeriods(contract, today).find((p) => p.start === start) : undefined;
      if (!period) throw new ConflictException('That instalment is already invoiced or not due yet');
      const { defaultTaxRate } = await tx.organization.findUniqueOrThrow({ where: { id: organizationId }, select: { defaultTaxRate: true } });
      const invoice = await tx.invoice.create({
        data: {
          organizationId,
          customerId: contract.customerId,
          series: 'F',
          createdByUserId,
          fleetContractId: contract.id,
          periodStart: toDate(period.start),
          periodEnd: toDate(period.end),
        },
      });
      const { code, make, model } = contract.machine;
      const dates = contract.type === 'SALE' ? '' : ` del ${dayText(period.start)} al ${dayText(period.end)}`;
      const net = installmentDto(contract, period).amount;
      await this.lines.replaceLines(tx, { invoiceId: invoice.id }, [
        {
          kind: 'OTHER',
          description: `${CONCEPT[contract.type]} de ${code} ${make} ${model}${dates} (${fleetContractCode(contract.number)})`,
          quantity: period.units,
          unitPrice: contract.amount,
          taxRate: defaultTaxRate,
          net,
        },
      ]);
      return invoice.id;
    });
    return { id };
  }

  /** Drafts of all the instalments due. Each goes in its own transaction: if someone else invoices one at the same time, it is skipped. */
  async billAll() {
    let created = 0;
    for (const { contractId, start } of await this.due()) {
      try {
        await this.bill({ contractId, start });
        created++;
      } catch (error) {
        if (!(error instanceof ConflictException)) throw error;
      }
    }
    return { created };
  }

  private async today() {
    const { timezone } = await this.prisma.client.organization.findUniqueOrThrow({ where: { id: this.user.organizationId }, select: { timezone: true } });
    return dateInZone(new Date(), timezone);
  }
}

const duePeriods = (c: ContractRow, today: string) =>
  dueInstallments(
    {
      billingPeriod: c.billingPeriod,
      startDate: fromDate(c.startDate),
      endDate: c.endDate && fromDate(c.endDate),
      billingFrom: c.billingFrom && fromDate(c.billingFrom),
    },
    c.invoices.map((i) => ({ start: fromDate(i.periodStart!), end: fromDate(i.periodEnd!) })),
    today,
  );

const installmentDto = (c: ContractRow, period: InstallmentPeriod): InstallmentDto => ({
  ...period,
  contractId: c.id,
  contractCode: fleetContractCode(c.number),
  machineLabel: `${c.machine.code} ${c.machine.make} ${c.machine.model}`,
  customerName: c.customer.name,
  amount: lineNet(String(period.units), c.amount.toFixed(2)),
});
