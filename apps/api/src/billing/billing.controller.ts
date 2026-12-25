import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query, StreamableFile } from '@nestjs/common';
import { Can } from '@nestjs/authorization';
import {
  acceptQuoteSchema,
  addInvoicePartSchema,
  billInstallmentSchema,
  billInterventionSchema,
  createInvoiceSchema,
  createLineSchema,
  createPaymentSchema,
  installmentFilters,
  invoiceQuerySchema,
  issueInvoiceSchema,
  lineStockSchema,
  noChargeSchema,
  rectifyInvoiceSchema,
  rejectQuoteSchema,
  uninvoicedQuerySchema,
  type AcceptQuoteInput,
  type AddInvoicePartInput,
  type BillInstallmentInput,
  type BillInterventionInput,
  type CreateInvoiceInput,
  type CreateLineInput,
  type CreatePaymentInput,
  type InstallmentQuery,
  type InvoiceQuery,
  type IssueInvoiceInput,
  type LineStockInput,
  type NoChargeInput,
  type RectifyInvoiceInput,
  type RejectQuoteInput,
  type UninvoicedQuery,
} from '@motorops/shared';
import { BillingPolicy } from './billing.policy.js';
import { BillingService } from './billing.service.js';
import { InstallmentsService } from './installments.service.js';
import { QuotesService } from './quotes.service.js';

@Controller('work-orders/:id')
export class WorkOrderBillingController {
  constructor(
    private readonly billing: BillingService,
    private readonly quotes: QuotesService,
  ) {}

  @Get('billing')
  @Can(BillingPolicy, 'view')
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.billing.workOrderBilling(id);
  }

  @Post('quotes')
  @Can(BillingPolicy, 'manageQuotes')
  createQuote(@Param('id', ParseUUIDPipe) id: string) {
    return this.quotes.createQuote(id);
  }

  @Post('invoices')
  @Can(BillingPolicy, 'manageInvoices')
  createInvoice(@Param('id', ParseUUIDPipe) id: string) {
    return this.billing.createInvoice(id);
  }

  @Post('no-charge')
  @HttpCode(204)
  @Can(BillingPolicy, 'manageInvoices')
  noCharge(@Param('id', ParseUUIDPipe) id: string, @Body({ schema: noChargeSchema }) body: NoChargeInput) {
    return this.billing.setNoCharge(id, body);
  }

  @Delete('no-charge')
  @HttpCode(204)
  @Can(BillingPolicy, 'manageInvoices')
  charge(@Param('id', ParseUUIDPipe) id: string) {
    return this.billing.setNoCharge(id, null);
  }
}

@Controller('fleet/interventions/:id/invoice')
export class InterventionBillingController {
  constructor(private readonly billing: BillingService) {}

  @Post()
  @Can(BillingPolicy, 'manageInvoices')
  create(@Param('id', ParseUUIDPipe) id: string, @Body({ schema: billInterventionSchema }) body: BillInterventionInput) {
    return this.billing.createInterventionInvoice(id, body);
  }
}

@Controller('quotes')
export class QuotesController {
  constructor(private readonly quotes: QuotesService) {}

  @Get(':id')
  @Can(BillingPolicy, 'view')
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.quotes.getQuote(id);
  }

  @Post(':id/lines')
  @Can(BillingPolicy, 'manageQuotes')
  addLine(@Param('id', ParseUUIDPipe) id: string, @Body({ schema: createLineSchema }) body: CreateLineInput) {
    return this.quotes.addQuoteLine(id, body);
  }

  @Patch(':id/lines/:lineId')
  @Can(BillingPolicy, 'manageQuotes')
  updateLine(@Param('id', ParseUUIDPipe) id: string, @Param('lineId', ParseUUIDPipe) lineId: string, @Body({ schema: createLineSchema }) body: CreateLineInput) {
    return this.quotes.updateQuoteLine(id, lineId, body);
  }

  @Delete(':id/lines/:lineId')
  @Can(BillingPolicy, 'manageQuotes')
  deleteLine(@Param('id', ParseUUIDPipe) id: string, @Param('lineId', ParseUUIDPipe) lineId: string) {
    return this.quotes.deleteQuoteLine(id, lineId);
  }

  @Post(':id/send')
  @Can(BillingPolicy, 'manageQuotes')
  send(@Param('id', ParseUUIDPipe) id: string) {
    return this.quotes.sendQuote(id);
  }

  @Post(':id/mark-sent')
  @Can(BillingPolicy, 'manageQuotes')
  markSent(@Param('id', ParseUUIDPipe) id: string) {
    return this.quotes.markQuoteSent(id);
  }

  @Post(':id/accept')
  @Can(BillingPolicy, 'manageQuotes')
  accept(@Param('id', ParseUUIDPipe) id: string, @Body({ schema: acceptQuoteSchema }) body: AcceptQuoteInput) {
    return this.quotes.acceptQuote(id, body);
  }

  @Post(':id/reject')
  @Can(BillingPolicy, 'manageQuotes')
  reject(@Param('id', ParseUUIDPipe) id: string, @Body({ schema: rejectQuoteSchema }) body: RejectQuoteInput) {
    return this.quotes.rejectQuote(id, body);
  }
}

@Controller('customers/:customerId/account')
export class CustomerAccountController {
  constructor(private readonly billing: BillingService) {}

  /** What the customer owes. */
  @Get()
  @Can(BillingPolicy, 'view')
  account(@Param('customerId', ParseUUIDPipe) customerId: string) {
    return this.billing.customerAccount(customerId);
  }
}

/** Instalments of the machinery contracts due to be invoiced. */
@Controller('contract-installments')
export class InstallmentsController {
  constructor(private readonly installments: InstallmentsService) {}

  @Get()
  @Can(BillingPolicy, 'view')
  due(@Query({ schema: installmentFilters }) query: InstallmentQuery) {
    return this.installments.due(query.contractId);
  }

  @Post('invoices')
  @Can(BillingPolicy, 'manageInvoices')
  bill(@Body({ schema: billInstallmentSchema }) body: BillInstallmentInput) {
    return this.installments.bill(body);
  }

  @Post('invoices/all')
  @HttpCode(200)
  @Can(BillingPolicy, 'manageInvoices')
  billAll() {
    return this.installments.billAll();
  }
}

@Controller('invoices')
export class InvoicesController {
  constructor(private readonly billing: BillingService) {}

  @Get()
  @Can(BillingPolicy, 'view')
  list(@Query({ schema: invoiceQuerySchema }) query: InvoiceQuery) {
    return this.billing.listInvoices(query);
  }

  /** Finished jobs that have no invoice yet. */
  @Get('uninvoiced')
  @Can(BillingPolicy, 'view')
  uninvoiced(@Query({ schema: uninvoicedQuerySchema }) query: UninvoicedQuery) {
    return this.billing.uninvoiced(query);
  }

  @Post()
  @Can(BillingPolicy, 'manageInvoices')
  create(@Body({ schema: createInvoiceSchema }) body: CreateInvoiceInput) {
    return this.billing.createManualInvoice(body);
  }

  @Get(':id')
  @Can(BillingPolicy, 'view')
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.billing.getInvoice(id);
  }

  @Get(':id/pdf')
  @Can(BillingPolicy, 'view')
  async pdf(@Param('id', ParseUUIDPipe) id: string) {
    const { bytes, filename } = await this.billing.pdf(id);
    return new StreamableFile(bytes, { type: 'application/pdf', disposition: `inline; filename="${filename}"` });
  }

  @Get(':id/facturae')
  @Can(BillingPolicy, 'view')
  async facturae(@Param('id', ParseUUIDPipe) id: string) {
    const { xml, filename } = await this.billing.facturae(id);
    return new StreamableFile(Buffer.from(xml, 'utf8'), { type: 'application/xml; charset=utf-8', disposition: `attachment; filename="${filename}"` });
  }

  @Delete(':id')
  @HttpCode(204)
  @Can(BillingPolicy, 'manageInvoices')
  delete(@Param('id', ParseUUIDPipe) id: string) {
    return this.billing.deleteDraft(id);
  }

  @Post(':id/lines')
  @Can(BillingPolicy, 'manageInvoices')
  addLine(@Param('id', ParseUUIDPipe) id: string, @Body({ schema: createLineSchema }) body: CreateLineInput) {
    return this.billing.addInvoiceLine(id, body);
  }

  @Patch(':id/lines/:lineId')
  @Can(BillingPolicy, 'manageInvoices')
  updateLine(@Param('id', ParseUUIDPipe) id: string, @Param('lineId', ParseUUIDPipe) lineId: string, @Body({ schema: createLineSchema }) body: CreateLineInput) {
    return this.billing.updateInvoiceLine(id, lineId, body);
  }

  @Delete(':id/lines/:lineId')
  @Can(BillingPolicy, 'manageInvoices')
  deleteLine(@Param('id', ParseUUIDPipe) id: string, @Param('lineId', ParseUUIDPipe) lineId: string) {
    return this.billing.deleteInvoiceLine(id, lineId);
  }

  @Post(':id/parts')
  @Can(BillingPolicy, 'manageInvoices')
  addPart(@Param('id', ParseUUIDPipe) id: string, @Body({ schema: addInvoicePartSchema }) body: AddInvoicePartInput) {
    return this.billing.addInvoicePart(id, body);
  }

  @Patch(':id/lines/:lineId/stock')
  @Can(BillingPolicy, 'manageInvoices')
  setLineStock(@Param('id', ParseUUIDPipe) id: string, @Param('lineId', ParseUUIDPipe) lineId: string, @Body({ schema: lineStockSchema }) body: LineStockInput) {
    return this.billing.setLineStock(id, lineId, body);
  }

  @Post(':id/issue')
  @Can(BillingPolicy, 'manageInvoices')
  issue(@Param('id', ParseUUIDPipe) id: string, @Body({ schema: issueInvoiceSchema }) body: IssueInvoiceInput) {
    return this.billing.issue(id, body);
  }

  @Post(':id/rectify')
  @Can(BillingPolicy, 'manageInvoices')
  rectify(@Param('id', ParseUUIDPipe) id: string, @Body({ schema: rectifyInvoiceSchema }) body: RectifyInvoiceInput) {
    return this.billing.rectify(id, body);
  }

  @Post(':id/payments')
  @Can(BillingPolicy, 'managePayments')
  pay(@Param('id', ParseUUIDPipe) id: string, @Body({ schema: createPaymentSchema }) body: CreatePaymentInput) {
    return this.billing.addPayment(id, body);
  }
}

@Controller('verifactu')
export class VerifactuController {
  constructor(private readonly billing: BillingService) {}

  @Get('chain')
  @Can(BillingPolicy, 'view')
  chain() {
    return this.billing.verifyChain();
  }
}
