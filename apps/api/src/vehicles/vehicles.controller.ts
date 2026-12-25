import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { Can } from '@nestjs/authorization';
import {
  createVehicleSchema,
  updateVehicleSchema,
  vehicleQuerySchema,
  type CreateVehicleInput,
  type UpdateVehicleInput,
  type VehicleQuery,
} from '@motorops/shared';
import { VehiclePolicy } from './vehicle.policy.js';
import { VehiclesService } from './vehicles.service.js';

@Controller('vehicles')
export class VehiclesController {
  constructor(private readonly vehicles: VehiclesService) {}

  @Get()
  @Can(VehiclePolicy, 'view')
  list(@Query({ schema: vehicleQuerySchema }) query: VehicleQuery) {
    return this.vehicles.list(query);
  }

  @Get(':id')
  @Can(VehiclePolicy, 'view')
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.vehicles.get(id);
  }

  @Post()
  @Can(VehiclePolicy, 'manage')
  create(@Body({ schema: createVehicleSchema }) body: CreateVehicleInput) {
    return this.vehicles.create(body);
  }

  @Patch(':id')
  @Can(VehiclePolicy, 'manage')
  update(@Param('id', ParseUUIDPipe) id: string, @Body({ schema: updateVehicleSchema }) body: UpdateVehicleInput) {
    return this.vehicles.update(id, body);
  }

  @Delete(':id')
  @Can(VehiclePolicy, 'manage')
  @HttpCode(204)
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.vehicles.remove(id);
  }
}
