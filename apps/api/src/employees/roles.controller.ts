import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { Can } from '@nestjs/authorization';
import { customRoleSchema, type CustomRoleInput } from '@motorops/shared';
import { MembershipPolicy } from './membership.policy.js';
import { RolesService } from './roles.service.js';

@Controller('roles')
export class RolesController {
  constructor(private readonly roles: RolesService) {}

  @Get()
  @Can(MembershipPolicy, 'manage')
  list() {
    return this.roles.list();
  }

  @Post()
  @Can(MembershipPolicy, 'manage')
  create(@Body({ schema: customRoleSchema }) body: CustomRoleInput) {
    return this.roles.create(body);
  }

  @Patch(':id')
  @Can(MembershipPolicy, 'manage')
  update(@Param('id', ParseUUIDPipe) id: string, @Body({ schema: customRoleSchema }) body: CustomRoleInput) {
    return this.roles.update(id, body);
  }

  @Delete(':id')
  @HttpCode(204)
  @Can(MembershipPolicy, 'manage')
  async remove(@Param('id', ParseUUIDPipe) id: string) {
    await this.roles.remove(id);
  }
}
