import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query, StreamableFile } from '@nestjs/common';
import { Can } from '@nestjs/authorization';
import {
  attachDeliveryNoteSchema,
  createDeliveryNoteSchema,
  createSupplierInvoiceSchema,
  createSupplierPaymentSchema,
  createSupplierReturnSchema,
  deliveryNoteQuerySchema,
  supplierInvoiceLineSchema,
  supplierInvoiceQuerySchema,
  updateDeliveryNoteSchema,
  updateSupplierInvoiceSchema,
  type AttachDeliveryNoteInput,
  type CreateDeliveryNoteInput,
  type CreateSupplierInvoiceInput,
  type CreateSupplierPaymentInput,
  type CreateSupplierReturnInput,
  type DeliveryNoteQuery,
  type SupplierInvoiceLineInput,
  type SupplierInvoiceQuery,
  type UpdateDeliveryNoteInput,
  type UpdateSupplierInvoiceInput,
} from '@motorops/shared';
import { DeliveryNotesService } from './delivery-notes.service.js';
import { PurchasingPolicy } from './purchasing.policy.js';
import { SupplierInvoicesService } from './supplier-invoices.service.js';

@Controller('delivery-notes')
export class DeliveryNotesController {
  constructor(private readonly notes: DeliveryNotesService) {}

  @Get()
  @Can(PurchasingPolicy, 'view')
  list(@Query({ schema: deliveryNoteQuerySchema }) query: DeliveryNoteQuery) {
    return this.notes.list(query);
  }

  @Get(':id')
  @Can(PurchasingPolicy, 'view')
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.notes.get(id);
  }

  @Post()
  @Can(PurchasingPolicy, 'manage')
  create(@Body({ schema: createDeliveryNoteSchema }) body: CreateDeliveryNoteInput) {
    return this.notes.create(body);
  }

  @Post(':id/returns')
  @Can(PurchasingPolicy, 'manage')
  createReturn(@Param('id', ParseUUIDPipe) id: string, @Body({ schema: createSupplierReturnSchema }) body: CreateSupplierReturnInput) {
    return this.notes.createReturn(id, body);
  }

  /** Only for a return: the document that goes with the goods. */
  @Get(':id/pdf')
  @Can(PurchasingPolicy, 'view')
  async pdf(@Param('id', ParseUUIDPipe) id: string) {
    const { bytes, filename } = await this.notes.returnPdf(id);
    return new StreamableFile(bytes, { type: 'application/pdf', disposition: `inline; filename="${filename}"` });
  }

  @Patch(':id')
  @Can(PurchasingPolicy, 'manage')
  update(@Param('id', ParseUUIDPipe) id: string, @Body({ schema: updateDeliveryNoteSchema }) body: UpdateDeliveryNoteInput) {
    return this.notes.update(id, body);
  }
}

@Controller('supplier-invoices')
export class SupplierInvoicesController {
  constructor(private readonly invoices: SupplierInvoicesService) {}

  @Get()
  @Can(PurchasingPolicy, 'view')
  list(@Query({ schema: supplierInvoiceQuerySchema }) query: SupplierInvoiceQuery) {
    return this.invoices.list(query);
  }

  /** Outstanding, overdue and uninvoiced delivery notes. It goes before `:id`. */
  @Get('summary')
  @Can(PurchasingPolicy, 'view')
  summary() {
    return this.invoices.summary();
  }

  @Get(':id')
  @Can(PurchasingPolicy, 'view')
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.invoices.get(id);
  }

  @Post()
  @Can(PurchasingPolicy, 'managePayables')
  create(@Body({ schema: createSupplierInvoiceSchema }) body: CreateSupplierInvoiceInput) {
    return this.invoices.create(body);
  }

  @Patch(':id')
  @Can(PurchasingPolicy, 'managePayables')
  update(@Param('id', ParseUUIDPipe) id: string, @Body({ schema: updateSupplierInvoiceSchema }) body: UpdateSupplierInvoiceInput) {
    return this.invoices.update(id, body);
  }

  @Delete(':id')
  @HttpCode(204)
  @Can(PurchasingPolicy, 'managePayables')
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.invoices.remove(id);
  }

  @Post(':id/lines')
  @Can(PurchasingPolicy, 'managePayables')
  addLine(@Param('id', ParseUUIDPipe) id: string, @Body({ schema: supplierInvoiceLineSchema }) body: SupplierInvoiceLineInput) {
    return this.invoices.addLine(id, body);
  }

  @Patch(':id/lines/:lineId')
  @Can(PurchasingPolicy, 'managePayables')
  updateLine(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('lineId', ParseUUIDPipe) lineId: string,
    @Body({ schema: supplierInvoiceLineSchema }) body: SupplierInvoiceLineInput,
  ) {
    return this.invoices.updateLine(id, lineId, body);
  }

  @Delete(':id/lines/:lineId')
  @Can(PurchasingPolicy, 'managePayables')
  removeLine(@Param('id', ParseUUIDPipe) id: string, @Param('lineId', ParseUUIDPipe) lineId: string) {
    return this.invoices.removeLine(id, lineId);
  }

  /** Adds a delivery note from the same supplier as a line. */
  @Post(':id/delivery-notes')
  @Can(PurchasingPolicy, 'managePayables')
  attach(@Param('id', ParseUUIDPipe) id: string, @Body({ schema: attachDeliveryNoteSchema }) body: AttachDeliveryNoteInput) {
    return this.invoices.attach(id, body.deliveryNoteId);
  }

  @Post(':id/post')
  @HttpCode(200)
  @Can(PurchasingPolicy, 'managePayables')
  post(@Param('id', ParseUUIDPipe) id: string) {
    return this.invoices.post(id);
  }

  @Post(':id/reopen')
  @HttpCode(200)
  @Can(PurchasingPolicy, 'managePayables')
  reopen(@Param('id', ParseUUIDPipe) id: string) {
    return this.invoices.reopen(id);
  }

  @Post(':id/payments')
  @Can(PurchasingPolicy, 'managePayables')
  addPayment(@Param('id', ParseUUIDPipe) id: string, @Body({ schema: createSupplierPaymentSchema }) body: CreateSupplierPaymentInput) {
    return this.invoices.addPayment(id, body);
  }
}
