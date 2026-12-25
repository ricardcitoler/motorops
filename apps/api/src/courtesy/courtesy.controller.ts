import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { Can } from '@nestjs/authorization';
import {
  courtesyLoanQuerySchema,
  courtesyVehicleQuerySchema,
  createCourtesyLoanSchema,
  createCourtesyVehicleSchema,
  returnCourtesyLoanSchema,
  updateCourtesyLoanSchema,
  updateCourtesyVehicleSchema,
  type CourtesyLoanQuery,
  type CourtesyVehicleQuery,
  type CreateCourtesyLoanInput,
  type CreateCourtesyVehicleInput,
  type ReturnCourtesyLoanInput,
  type UpdateCourtesyLoanInput,
  type UpdateCourtesyVehicleInput,
} from '@motorops/shared';
import { CourtesyPolicy } from './courtesy.policy.js';
import { CourtesyService } from './courtesy.service.js';

/** Courtesy cars (`/courtesy-vehicles`) and their loans (`/courtesy-loans`). */
@Controller()
export class CourtesyController {
  constructor(private readonly courtesy: CourtesyService) {}

  @Get('courtesy-vehicles')
  @Can(CourtesyPolicy, 'view')
  list(@Query({ schema: courtesyVehicleQuerySchema }) query: CourtesyVehicleQuery) {
    return this.courtesy.list(query);
  }

  // Before ':id' so that "summary" is not read as an id.
  @Get('courtesy-vehicles/summary')
  @Can(CourtesyPolicy, 'view')
  summary() {
    return this.courtesy.summary();
  }

  @Get('courtesy-vehicles/:id')
  @Can(CourtesyPolicy, 'view')
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.courtesy.get(id);
  }

  @Post('courtesy-vehicles')
  @Can(CourtesyPolicy, 'manage')
  create(@Body({ schema: createCourtesyVehicleSchema }) body: CreateCourtesyVehicleInput) {
    return this.courtesy.create(body);
  }

  @Patch('courtesy-vehicles/:id')
  @Can(CourtesyPolicy, 'manage')
  update(@Param('id', ParseUUIDPipe) id: string, @Body({ schema: updateCourtesyVehicleSchema }) body: UpdateCourtesyVehicleInput) {
    return this.courtesy.update(id, body);
  }

  @Delete('courtesy-vehicles/:id')
  @Can(CourtesyPolicy, 'manage')
  @HttpCode(204)
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.courtesy.remove(id);
  }

  @Get('courtesy-loans')
  @Can(CourtesyPolicy, 'view')
  loans(@Query({ schema: courtesyLoanQuerySchema }) query: CourtesyLoanQuery) {
    return this.courtesy.loans(query);
  }

  @Post('courtesy-loans')
  @Can(CourtesyPolicy, 'lend')
  lend(@Body({ schema: createCourtesyLoanSchema }) body: CreateCourtesyLoanInput) {
    return this.courtesy.lend(body);
  }

  @Patch('courtesy-loans/:id')
  @Can(CourtesyPolicy, 'lend')
  updateLoan(@Param('id', ParseUUIDPipe) id: string, @Body({ schema: updateCourtesyLoanSchema }) body: UpdateCourtesyLoanInput) {
    return this.courtesy.updateLoan(id, body);
  }

  @Post('courtesy-loans/:id/return')
  @Can(CourtesyPolicy, 'lend')
  giveBack(@Param('id', ParseUUIDPipe) id: string, @Body({ schema: returnCourtesyLoanSchema }) body: ReturnCourtesyLoanInput) {
    return this.courtesy.giveBack(id, body);
  }
}
