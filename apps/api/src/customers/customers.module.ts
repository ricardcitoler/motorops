import { Module } from '@nestjs/common';
import { CustomerPolicy } from './customer.policy.js';
import { CustomersController } from './customers.controller.js';
import { CustomersService } from './customers.service.js';

@Module({
  controllers: [CustomersController],
  providers: [CustomersService, CustomerPolicy],
  exports: [CustomersService],
})
export class CustomersModule {}
