import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { Can } from '@nestjs/authorization';
import {
  createProductSchema,
  idempotentActionSchema,
  productQuerySchema,
  reservePartSchema,
  returnPartSchema,
  stockAdjustmentSchema,
  stockEntrySchema,
  updateProductSchema,
  type CreateProductInput,
  type IdempotentActionInput,
  type ProductQuery,
  type ReservePartInput,
  type ReturnPartInput,
  type StockAdjustmentInput,
  type StockEntryInput,
  type UpdateProductInput,
} from '@motorops/shared';
import { InventoryPolicy } from './inventory.policy.js';
import { InventoryService } from './inventory.service.js';

@Controller('products')
export class ProductsController {
  constructor(private readonly inventory: InventoryService) {}

  @Get()
  @Can(InventoryPolicy, 'view')
  list(@Query({ schema: productQuerySchema }) query: ProductQuery) {
    return this.inventory.list(query);
  }

  @Get(':id')
  @Can(InventoryPolicy, 'view')
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.inventory.get(id);
  }

  @Get(':id/movements')
  @Can(InventoryPolicy, 'view')
  movements(@Param('id', ParseUUIDPipe) id: string) {
    return this.inventory.movements(id);
  }

  @Post()
  @Can(InventoryPolicy, 'manage')
  create(@Body({ schema: createProductSchema }) body: CreateProductInput) {
    return this.inventory.create(body);
  }

  @Patch(':id')
  @Can(InventoryPolicy, 'manage')
  update(@Param('id', ParseUUIDPipe) id: string, @Body({ schema: updateProductSchema }) body: UpdateProductInput) {
    return this.inventory.update(id, body);
  }

  @Delete(':id')
  @Can(InventoryPolicy, 'manage')
  @HttpCode(204)
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.inventory.remove(id);
  }

  @Post(':id/entries')
  @Can(InventoryPolicy, 'manage')
  entry(@Param('id', ParseUUIDPipe) id: string, @Body({ schema: stockEntrySchema }) body: StockEntryInput) {
    return this.inventory.entry(id, body);
  }

  @Post(':id/adjustments')
  @Can(InventoryPolicy, 'adjust')
  adjust(@Param('id', ParseUUIDPipe) id: string, @Body({ schema: stockAdjustmentSchema }) body: StockAdjustmentInput) {
    return this.inventory.adjust(id, body);
  }
}

@Controller('work-orders/:id/parts')
export class WorkOrderPartsController {
  constructor(private readonly inventory: InventoryService) {}

  @Get()
  @Can(InventoryPolicy, 'viewParts')
  list(@Param('id', ParseUUIDPipe) id: string) {
    return this.inventory.workOrderParts(id);
  }

  @Post()
  @Can(InventoryPolicy, 'parts')
  reserve(@Param('id', ParseUUIDPipe) id: string, @Body({ schema: reservePartSchema }) body: ReservePartInput) {
    return this.inventory.reserve(id, body);
  }
}

/** :id is the reservation. */
@Controller('parts')
export class PartsController {
  constructor(private readonly inventory: InventoryService) {}

  @Post(':id/consume')
  @Can(InventoryPolicy, 'parts')
  consume(@Param('id', ParseUUIDPipe) id: string, @Body({ schema: idempotentActionSchema }) body: IdempotentActionInput) {
    return this.inventory.consume(id, body);
  }

  @Post(':id/release')
  @Can(InventoryPolicy, 'parts')
  release(@Param('id', ParseUUIDPipe) id: string, @Body({ schema: idempotentActionSchema }) body: IdempotentActionInput) {
    return this.inventory.release(id, body);
  }
}

/** :id is the consumption movement being returned. */
@Controller('stock-movements')
export class StockMovementsController {
  constructor(private readonly inventory: InventoryService) {}

  @Post(':id/returns')
  @Can(InventoryPolicy, 'parts')
  returnPart(@Param('id', ParseUUIDPipe) id: string, @Body({ schema: returnPartSchema }) body: ReturnPartInput) {
    return this.inventory.returnPart(id, body);
  }
}
