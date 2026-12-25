import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query, StreamableFile } from '@nestjs/common';
import { Can } from '@nestjs/authorization';
import {
  createPurchaseOrderSchema,
  createSupplierSchema,
  emailPurchaseOrderSchema,
  listQuerySchema,
  orderPartSchema,
  purchaseOrderLineSchema,
  purchaseOrderQuerySchema,
  receivePurchaseOrderSchema,
  updatePurchaseOrderSchema,
  updateSupplierSchema,
  type CreatePurchaseOrderInput,
  type CreateSupplierInput,
  type EmailPurchaseOrderInput,
  type ListQuery,
  type OrderPartInput,
  type PurchaseOrderLineInput,
  type PurchaseOrderQuery,
  type ReceivePurchaseOrderInput,
  type UpdatePurchaseOrderInput,
  type UpdateSupplierInput,
} from '@motorops/shared';
import { PurchasingPolicy } from './purchasing.policy.js';
import { PurchasingService } from './purchasing.service.js';

@Controller('suppliers')
export class SuppliersController {
  constructor(private readonly purchasing: PurchasingService) {}

  @Get()
  @Can(PurchasingPolicy, 'view')
  list(@Query({ schema: listQuerySchema }) query: ListQuery) {
    return this.purchasing.listSuppliers(query);
  }

  @Get(':id')
  @Can(PurchasingPolicy, 'view')
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.purchasing.getSupplier(id);
  }

  @Post()
  @Can(PurchasingPolicy, 'manage')
  create(@Body({ schema: createSupplierSchema }) body: CreateSupplierInput) {
    return this.purchasing.createSupplier(body);
  }

  @Patch(':id')
  @Can(PurchasingPolicy, 'manage')
  update(@Param('id', ParseUUIDPipe) id: string, @Body({ schema: updateSupplierSchema }) body: UpdateSupplierInput) {
    return this.purchasing.updateSupplier(id, body);
  }

  @Delete(':id')
  @Can(PurchasingPolicy, 'manage')
  @HttpCode(204)
  removeSupplier(@Param('id', ParseUUIDPipe) id: string) {
    return this.purchasing.removeSupplier(id);
  }
}

@Controller('work-orders/:workOrderId/purchases')
export class WorkOrderPurchasesController {
  constructor(private readonly purchasing: PurchasingService) {}

  /** Orders a part for the work order; returns the draft order it ended up in. */
  @Post()
  @Can(PurchasingPolicy, 'manage')
  order(@Param('workOrderId', ParseUUIDPipe) workOrderId: string, @Body({ schema: orderPartSchema }) body: OrderPartInput) {
    return this.purchasing.orderForWorkOrder(workOrderId, body);
  }
}

@Controller('purchase-orders')
export class PurchaseOrdersController {
  constructor(private readonly purchasing: PurchasingService) {}

  @Get()
  @Can(PurchasingPolicy, 'view')
  list(@Query({ schema: purchaseOrderQuerySchema }) query: PurchaseOrderQuery) {
    return this.purchasing.list(query);
  }

  @Get(':id')
  @Can(PurchasingPolicy, 'view')
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.purchasing.get(id);
  }

  @Post()
  @Can(PurchasingPolicy, 'manage')
  create(@Body({ schema: createPurchaseOrderSchema }) body: CreatePurchaseOrderInput) {
    return this.purchasing.create(body);
  }

  @Patch(':id')
  @Can(PurchasingPolicy, 'manage')
  update(@Param('id', ParseUUIDPipe) id: string, @Body({ schema: updatePurchaseOrderSchema }) body: UpdatePurchaseOrderInput) {
    return this.purchasing.update(id, body);
  }

  @Post(':id/lines')
  @Can(PurchasingPolicy, 'manage')
  addLine(@Param('id', ParseUUIDPipe) id: string, @Body({ schema: purchaseOrderLineSchema }) body: PurchaseOrderLineInput) {
    return this.purchasing.addLine(id, body);
  }

  @Delete(':id/lines/:lineId')
  @Can(PurchasingPolicy, 'manage')
  removeLine(@Param('id', ParseUUIDPipe) id: string, @Param('lineId', ParseUUIDPipe) lineId: string) {
    return this.purchasing.removeLine(id, lineId);
  }

  /** Adds the low-stock parts that are not in the order yet. */
  @Post(':id/low-stock')
  @Can(PurchasingPolicy, 'manage')
  addLowStock(@Param('id', ParseUUIDPipe) id: string) {
    return this.purchasing.addLowStock(id);
  }

  @Post(':id/send')
  @HttpCode(200)
  @Can(PurchasingPolicy, 'manage')
  send(@Param('id', ParseUUIDPipe) id: string) {
    return this.purchasing.send(id);
  }

  /** Emails it to the supplier with its PDF; if a draft, it also marks it as sent. */
  @Post(':id/email')
  @HttpCode(200)
  @Can(PurchasingPolicy, 'manage')
  email(@Param('id', ParseUUIDPipe) id: string, @Body({ schema: emailPurchaseOrderSchema }) body: EmailPurchaseOrderInput) {
    return this.purchasing.email(id, body);
  }

  @Get(':id/pdf')
  @Can(PurchasingPolicy, 'view')
  async pdf(@Param('id', ParseUUIDPipe) id: string) {
    const { bytes, filename } = await this.purchasing.pdf(id);
    return new StreamableFile(bytes, { type: 'application/pdf', disposition: `inline; filename="${filename}"` });
  }

  @Post(':id/cancel')
  @HttpCode(200)
  @Can(PurchasingPolicy, 'manage')
  cancel(@Param('id', ParseUUIDPipe) id: string) {
    return this.purchasing.cancel(id);
  }

  @Post(':id/receipts')
  @HttpCode(200)
  @Can(PurchasingPolicy, 'manage')
  receive(@Param('id', ParseUUIDPipe) id: string, @Body({ schema: receivePurchaseOrderSchema }) body: ReceivePurchaseOrderInput) {
    return this.purchasing.receive(id, body);
  }
}
