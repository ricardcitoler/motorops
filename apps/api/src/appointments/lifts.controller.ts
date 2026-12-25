import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { Can } from '@nestjs/authorization';
import { createLiftSchema, employeeQuerySchema, updateLiftSchema, type CreateLiftInput, type EmployeeQuery, type UpdateLiftInput } from '@motorops/shared';
import { AppointmentPolicy } from './appointment.policy.js';
import { LiftsService } from './lifts.service.js';

@Controller('lifts')
export class LiftsController {
  constructor(private readonly lifts: LiftsService) {}

  // Same filters as employees: page, search and only those in use.
  @Get()
  @Can(AppointmentPolicy, 'view')
  list(@Query({ schema: employeeQuerySchema }) query: EmployeeQuery) {
    return this.lifts.list(query);
  }

  @Post()
  @Can(AppointmentPolicy, 'manage')
  create(@Body({ schema: createLiftSchema }) body: CreateLiftInput) {
    return this.lifts.create(body);
  }

  @Patch(':id')
  @Can(AppointmentPolicy, 'manage')
  update(@Param('id', ParseUUIDPipe) id: string, @Body({ schema: updateLiftSchema }) body: UpdateLiftInput) {
    return this.lifts.update(id, body);
  }

  @Delete(':id')
  @HttpCode(204)
  @Can(AppointmentPolicy, 'manage')
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.lifts.remove(id);
  }
}

/** Employees who can be given an appointment, without their record: the front desk runs the calendar but does not see the staff list. */
@Controller('agenda-employees')
export class AgendaEmployeesController {
  constructor(private readonly lifts: LiftsService) {}

  @Get()
  @Can(AppointmentPolicy, 'view')
  list(@Query({ schema: employeeQuerySchema }) query: EmployeeQuery) {
    return this.lifts.employees(query);
  }
}
