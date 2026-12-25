import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { Can } from '@nestjs/authorization';
import {
  appointmentQuerySchema,
  createAppointmentSchema,
  updateAppointmentSchema,
  type AppointmentQuery,
  type CreateAppointmentInput,
  type UpdateAppointmentInput,
} from '@motorops/shared';
import { AppointmentPolicy } from './appointment.policy.js';
import { AppointmentsService } from './appointments.service.js';

@Controller('appointments')
export class AppointmentsController {
  constructor(private readonly appointments: AppointmentsService) {}

  @Get()
  @Can(AppointmentPolicy, 'view')
  list(@Query({ schema: appointmentQuerySchema }) query: AppointmentQuery) {
    return this.appointments.list(query);
  }

  @Get(':id')
  @Can(AppointmentPolicy, 'view')
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.appointments.get(id);
  }

  @Post()
  @Can(AppointmentPolicy, 'manage')
  create(@Body({ schema: createAppointmentSchema }) body: CreateAppointmentInput) {
    return this.appointments.create(body);
  }

  @Patch(':id')
  @Can(AppointmentPolicy, 'manage')
  update(@Param('id', ParseUUIDPipe) id: string, @Body({ schema: updateAppointmentSchema }) body: UpdateAppointmentInput) {
    return this.appointments.update(id, body);
  }
}
