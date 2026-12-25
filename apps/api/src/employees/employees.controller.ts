import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { Can } from '@nestjs/authorization';
import {
  createEmployeeSchema,
  updateEmployeeSchema,
  employeeQuerySchema,
  type CreateEmployeeInput,
  type UpdateEmployeeInput,
  type EmployeeQuery,
} from '@motorops/shared';
import { EmployeePolicy } from './employee.policy.js';
import { EmployeesService } from './employees.service.js';

@Controller('employees')
export class EmployeesController {
  constructor(private readonly employees: EmployeesService) {}

  @Get()
  @Can(EmployeePolicy, 'view')
  list(@Query({ schema: employeeQuerySchema }) query: EmployeeQuery) {
    return this.employees.list(query);
  }

  @Get(':id')
  @Can(EmployeePolicy, 'view')
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.employees.get(id);
  }

  @Post()
  @Can(EmployeePolicy, 'manage')
  create(@Body({ schema: createEmployeeSchema }) body: CreateEmployeeInput) {
    return this.employees.create(body);
  }

  @Patch(':id')
  @Can(EmployeePolicy, 'manage')
  update(@Param('id', ParseUUIDPipe) id: string, @Body({ schema: updateEmployeeSchema }) body: UpdateEmployeeInput) {
    return this.employees.update(id, body);
  }

  @Delete(':id')
  @Can(EmployeePolicy, 'manage')
  @HttpCode(204)
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.employees.remove(id);
  }
}
