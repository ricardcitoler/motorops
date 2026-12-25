import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { Can } from '@nestjs/authorization';
import {
  createMembershipSchema,
  listQuerySchema,
  updateMembershipSchema,
  type CreateMembershipInput,
  type ListQuery,
  type UpdateMembershipInput,
} from '@motorops/shared';
import { MembershipPolicy } from './membership.policy.js';
import { MembershipsService } from './memberships.service.js';

@Controller('memberships')
export class MembershipsController {
  constructor(private readonly memberships: MembershipsService) {}

  @Get()
  @Can(MembershipPolicy, 'manage')
  list(@Query({ schema: listQuerySchema }) query: ListQuery) {
    return this.memberships.list(query);
  }

  @Post()
  @Can(MembershipPolicy, 'manage')
  create(@Body({ schema: createMembershipSchema }) body: CreateMembershipInput) {
    return this.memberships.create(body);
  }

  /** Sends again the email with which the person confirms the access. */
  @Post(':id/invitation')
  @HttpCode(204)
  @Can(MembershipPolicy, 'manage')
  invite(@Param('id', ParseUUIDPipe) id: string) {
    return this.memberships.invite(id);
  }

  /** For whoever has lost their phone and recovery codes. */
  @Delete(':id/two-factor')
  @HttpCode(204)
  @Can(MembershipPolicy, 'manage')
  removeTwoFactor(@Param('id', ParseUUIDPipe) id: string) {
    return this.memberships.removeTwoFactor(id);
  }

  @Patch(':id')
  @Can(MembershipPolicy, 'manage')
  update(@Param('id', ParseUUIDPipe) id: string, @Body({ schema: updateMembershipSchema }) body: UpdateMembershipInput) {
    return this.memberships.update(id, body);
  }
}
