import { Module } from '@nestjs/common';
import { InventoryPolicy } from './inventory.policy.js';
import { PartsController, ProductsController, StockMovementsController, WorkOrderPartsController } from './inventory.controller.js';
import { InventoryService } from './inventory.service.js';

@Module({
  controllers: [ProductsController, WorkOrderPartsController, PartsController, StockMovementsController],
  providers: [InventoryService, InventoryPolicy],
  exports: [InventoryService],
})
export class InventoryModule {}
