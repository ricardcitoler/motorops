import { Injectable } from '@nestjs/common';
import { AuthenticationContext } from '@nestjs/authentication';
import { can, dateInZone, documentTotals, invoiceCode, sumTaxes, type AdvisorExportDto, type ReportQuery } from '@motorops/shared';
import type { Party } from '../billing/invoice-pdf.js';
import { lineMoney } from '../billing/document-lines.service.js';
import { fromDate, inDayRange } from '../database/dates.js';
import { PrismaService } from '../database/prisma.service.js';

const BATCH = 5000;

/** All the rows of a read with relations, in batches: in one go, with more than 32,767, PostgreSQL does not allow that many parameters. */
async function inBatches<T extends { id: string }>(read: (page: { take: number; skip?: number; cursor?: { id: string } }) => Promise<T[]>) {
  const rows: T[] = [];
  for (let last: T | undefined; ; ) {
    const batch = await read({ take: BATCH, ...(last && { skip: 1, cursor: { id: last.id } }) });
    for (const row of batch) rows.push(row);
    if (batch.length < BATCH) return rows;
    last = batch.at(-1);
  }
}

/** Invoices issued, received and payments of a period, for the accountant's file (the web app builds it). */
@Injectable()
export class AdvisorExportService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auth: AuthenticationContext,
  ) {}

  async export(q: ReportQuery): Promise<AdvisorExportDto> {
    const user = this.auth.requireUser();
    const { organizationId } = user;
    const db = this.prisma.client;
    const { timezone } = await db.organization.findUniqueOrThrow({ where: { id: organizationId }, select: { timezone: true } });
    const range = { gte: new Date(q.from), lt: new Date(q.to) };
    const received = { organizationId, issueDate: inDayRange(q, timezone) };
    const viewPurchases = can(user, 'purchases.view');

    const [issued, supplierInvoices, receivedDrafts, payments] = await Promise.all([
      inBatches((page) => db.invoice.findMany({
        ...page,
        where: { organizationId, status: 'ISSUED', issuedAt: range },
        select: {
          id: true,
          series: true,
          number: true,
          issuedAt: true,
          recipient: true,
          rectifies: { select: { series: true, number: true } },
          lines: { orderBy: { position: 'asc' } },
        },
        orderBy: [{ series: 'asc' }, { number: 'asc' }],
      })),
      viewPurchases
        ? db.supplierInvoice.findMany({
            where: { ...received, status: 'POSTED' },
            select: { number: true, issueDate: true, supplier: { select: { name: true, taxId: true } }, lines: { select: { taxRate: true, base: true, tax: true } } },
            orderBy: [{ issueDate: 'asc' }, { number: 'asc' }],
          })
        : null,
      viewPurchases ? db.supplierInvoice.count({ where: { ...received, status: 'DRAFT' } }) : 0,
      inBatches((page) => db.payment.findMany({
        ...page,
        where: { organizationId, paidAt: range },
        select: { id: true, paidAt: true, amount: true, method: true, note: true, invoice: { select: { series: true, number: true, recipient: true } } },
        orderBy: [{ paidAt: 'asc' }, { id: 'asc' }],
      })),
    ]);

    // Customer and tax ID, those of the copy stored on issue: what the invoice says.
    const party = (recipient: unknown) => ({ customerName: (recipient as Party).name, customerTaxId: (recipient as Party).taxId ?? null });
    return {
      issued: issued.map((i) => ({
        code: invoiceCode(i.series, i.number),
        date: dateInZone(i.issuedAt!, timezone),
        ...party(i.recipient),
        rectifies: i.rectifies && invoiceCode(i.rectifies.series, i.rectifies.number),
        taxes: documentTotals(i.lines.map(lineMoney)).taxes,
      })),
      received:
        supplierInvoices?.map((i) => ({
          number: i.number,
          date: fromDate(i.issueDate),
          supplierName: i.supplier.name,
          supplierTaxId: i.supplier.taxId,
          // The VAT amount, the one on the supplier's invoice: it is not recomputed.
          taxes: sumTaxes(i.lines.map((l) => ({ rate: l.taxRate.toFixed(2), base: l.base.toFixed(2), tax: l.tax.toFixed(2) }))),
        })) ?? null,
      receivedDrafts,
      payments: payments.map((p) => ({
        date: dateInZone(p.paidAt, timezone),
        invoiceCode: invoiceCode(p.invoice.series, p.invoice.number),
        ...party(p.invoice.recipient),
        method: p.method,
        amount: p.amount.toFixed(2),
        note: p.note,
      })),
    };
  }
}
