import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { Can } from '@nestjs/authorization';
import {
  createCustomerSchema,
  listQuerySchema,
  updateCustomerSchema,
  type CreateCustomerInput,
  type ListQuery,
  type UpdateCustomerInput,
} from '@motorops/shared';
import { CustomerPolicy } from './customer.policy.js';
import { CustomersService } from './customers.service.js';

@Controller('customers')
export class CustomersController {
  constructor(private readonly customers: CustomersService) {}

  @Get()
  @Can(CustomerPolicy, 'view')
  list(@Query({ schema: listQuerySchema }) query: ListQuery) {
    return this.customers.list(query);
  }

  @Get(':id')
  @Can(CustomerPolicy, 'view')
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.customers.get(id);
  }

  @Post()
  @Can(CustomerPolicy, 'manage')
  create(@Body({ schema: createCustomerSchema }) body: CreateCustomerInput) {
    return this.customers.create(body);
  }

  @Patch(':id')
  @Can(CustomerPolicy, 'manage')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body({ schema: updateCustomerSchema }) body: UpdateCustomerInput,
  ) {
    return this.customers.update(id, body);
  }

  @Delete(':id')
  @Can(CustomerPolicy, 'manage')
  @HttpCode(204)
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.customers.remove(id);
  }
}
