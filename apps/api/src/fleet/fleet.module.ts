import { Module } from '@nestjs/common';
import { InventoryModule } from '../inventory/inventory.module.js';
import { FleetController } from './fleet.controller.js';
import { FleetPolicy } from './fleet.policy.js';
import { FleetService } from './fleet.service.js';
import { HandoversController, HandoversService } from './handovers.js';
import { InterventionsController } from './interventions.controller.js';
import { InterventionsService } from './interventions.service.js';
import { ReviewsController, ReviewsService } from './reviews.js';

@Module({
  imports: [InventoryModule],
  controllers: [FleetController, HandoversController, InterventionsController, ReviewsController],
  providers: [FleetService, FleetPolicy, HandoversService, InterventionsService, ReviewsService],
  exports: [FleetService],
})
export class FleetModule {}
