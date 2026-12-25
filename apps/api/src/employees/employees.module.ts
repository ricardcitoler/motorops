import { Module } from '@nestjs/common';
import { EmployeePolicy } from './employee.policy.js';
import { EmployeesController } from './employees.controller.js';
import { EmployeesService } from './employees.service.js';
import { MembershipPolicy } from './membership.policy.js';
import { MembershipsController } from './memberships.controller.js';
import { RolesController } from './roles.controller.js';
import { RolesService } from './roles.service.js';
import { MembershipsService } from './memberships.service.js';

@Module({
  controllers: [EmployeesController, MembershipsController, RolesController],
  providers: [EmployeesService, EmployeePolicy, MembershipsService, MembershipPolicy, RolesService],
  exports: [EmployeesService],
})
export class EmployeesModule {}
