import { Module } from '@nestjs/common';
import { InventoryModule } from '../inventory/inventory.module.js';
import { DeliveryNotesService } from './delivery-notes.service.js';
import { DeliveryNotesController, SupplierInvoicesController } from './payables.controller.js';
import { SupplierInvoicesService } from './supplier-invoices.service.js';
import { PurchaseOrdersController, SuppliersController, WorkOrderPurchasesController } from './purchasing.controller.js';
import { PurchasingPolicy } from './purchasing.policy.js';
import { PurchasingService } from './purchasing.service.js';

@Module({
  imports: [InventoryModule],
  controllers: [SuppliersController, PurchaseOrdersController, WorkOrderPurchasesController, DeliveryNotesController, SupplierInvoicesController],
  providers: [PurchasingService, DeliveryNotesService, SupplierInvoicesService, PurchasingPolicy],
  exports: [PurchasingService],
})
export class PurchasingModule {}
