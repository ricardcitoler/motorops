import { Body, Controller, Delete, ForbiddenException, Get, HttpCode, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { AuthenticationContext } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import {
  can,
  createAbsenceSchema,
  createHolidaySchema,
  nationalHolidaysSchema,
  rejectAbsenceSchema,
  timeOffQuerySchema,
  type CreateAbsenceInput,
  type CreateHolidayInput,
  type NationalHolidaysInput,
  type RejectAbsenceInput,
  type TimeOffQuery,
} from '@motorops/shared';
import { TimeOffService } from './time-off.service.js';
import { TimePolicy } from './time.policy.js';

@Controller('time-off')
export class TimeOffController {
  constructor(
    private readonly timeOff: TimeOffService,
    private readonly auth: AuthenticationContext,
  ) {}

  @Get()
  @Can.Anyone()
  list(@Query({ schema: timeOffQuerySchema }) query: TimeOffQuery) {
    return this.timeOff.list(query);
  }

  /** Only the absences, to export them. */
  @Get('absences')
  @Can.Anyone()
  async absences(@Query({ schema: timeOffQuerySchema }) query: TimeOffQuery) {
    return (await this.timeOff.list(query)).absences;
  }

  @Post('holidays')
  @Can(TimePolicy, 'manageShifts')
  addHolidays(@Body({ schema: createHolidaySchema }) body: CreateHolidayInput) {
    return this.timeOff.addHolidays(body);
  }

  @Post('holidays/national')
  @Can(TimePolicy, 'manageShifts')
  addNational(@Body({ schema: nationalHolidaysSchema }) body: NationalHolidaysInput) {
    return this.timeOff.addNational(body);
  }

  @Delete('holidays/:id')
  @HttpCode(204)
  @Can(TimePolicy, 'manageShifts')
  async removeHoliday(@Param('id', ParseUUIDPipe) id: string) {
    await this.timeOff.removeHoliday(id);
  }

  /** Anyone can request days for themselves; recording them for someone else, whoever organises the shifts. */
  @Post('absences')
  @Can.Anyone()
  createAbsence(@Body({ schema: createAbsenceSchema }) body: CreateAbsenceInput) {
    if (body.employeeId && !can(this.auth.requireUser(), 'shifts.manage')) throw new ForbiddenException('You can only request days for yourself');
    return this.timeOff.createAbsence(body);
  }

  @Post('absences/:id/approve')
  @HttpCode(200)
  @Can(TimePolicy, 'manageShifts')
  approve(@Param('id', ParseUUIDPipe) id: string) {
    return this.timeOff.approve(id);
  }

  @Post('absences/:id/reject')
  @HttpCode(200)
  @Can(TimePolicy, 'manageShifts')
  reject(@Param('id', ParseUUIDPipe) id: string, @Body({ schema: rejectAbsenceSchema }) body: RejectAbsenceInput) {
    return this.timeOff.reject(id, body);
  }

  @Delete('absences/:id')
  @HttpCode(204)
  @Can.Anyone()
  async removeAbsence(@Param('id', ParseUUIDPipe) id: string) {
    await this.timeOff.removeAbsence(id);
  }
}
