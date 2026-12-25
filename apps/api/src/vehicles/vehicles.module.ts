import { Module } from '@nestjs/common';
import { VehiclePolicy } from './vehicle.policy.js';
import { VehiclesController } from './vehicles.controller.js';
import { VehiclesService } from './vehicles.service.js';

@Module({
  controllers: [VehiclesController],
  providers: [VehiclesService, VehiclePolicy],
  exports: [VehiclesService],
})
export class VehiclesModule {}
