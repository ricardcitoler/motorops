import { Module } from '@nestjs/common';
import { InventoryModule } from '../inventory/inventory.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { ReceptionService } from './reception.service.js';
import { InspectionsController, InspectionsService } from './inspections.js';
import { SignaturesController, SignaturesService } from './signatures.js';
import { WorkOrderPolicy } from './work-order.policy.js';
import { WorkOrdersController } from './work-orders.controller.js';
import { WorkOrdersService } from './work-orders.service.js';

@Module({
  imports: [InventoryModule, NotificationsModule],
  controllers: [WorkOrdersController, SignaturesController, InspectionsController],
  providers: [WorkOrdersService, ReceptionService, WorkOrderPolicy, SignaturesService, InspectionsService],
  exports: [WorkOrdersService],
})
export class WorkOrdersModule {}
