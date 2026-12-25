import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { Can } from '@nestjs/authorization';
import {
  addAttendanceSchema,
  addSessionSchema,
  clockSchema,
  correctAttendanceSchema,
  correctSessionSchema,
  createShiftSchema,
  startSessionSchema,
  stopSessionSchema,
  timeQuerySchema,
  type AddAttendanceInput,
  type AddSessionInput,
  type ClockInput,
  type CorrectAttendanceInput,
  type CorrectSessionInput,
  type CreateShiftInput,
  type StartSessionInput,
  type StopSessionInput,
  type TimeQuery,
} from '@motorops/shared';
import { TimePolicy } from './time.policy.js';
import { TimeService } from './time.service.js';

@Controller('workday')
export class WorkdayController {
  constructor(private readonly time: TimeService) {}

  @Get()
  @Can.Anyone()
  get() {
    return this.time.workday();
  }
}

@Controller('attendance')
export class AttendanceController {
  constructor(private readonly time: TimeService) {}

  @Get()
  @Can.Anyone()
  list(@Query({ schema: timeQuerySchema }) query: TimeQuery) {
    return this.time.listAttendance(query);
  }

  @Post()
  @Can(TimePolicy, 'correct')
  add(@Body({ schema: addAttendanceSchema }) body: AddAttendanceInput) {
    return this.time.addAttendance(body);
  }

  @Post('clock-in')
  @Can.Anyone()
  clockIn(@Body({ schema: clockSchema }) body: ClockInput) {
    return this.time.clockIn(body);
  }

  @Post('clock-out')
  @Can.Anyone()
  clockOut(@Body({ schema: clockSchema }) body: ClockInput) {
    return this.time.clockOut(body);
  }

  @Post('break-start')
  @Can.Anyone()
  breakStart(@Body({ schema: clockSchema }) body: ClockInput) {
    return this.time.breakStart(body);
  }

  @Post('break-end')
  @Can.Anyone()
  breakEnd(@Body({ schema: clockSchema }) body: ClockInput) {
    return this.time.breakEnd(body);
  }

  @Patch(':id')
  @Can(TimePolicy, 'correct')
  correct(@Param('id', ParseUUIDPipe) id: string, @Body({ schema: correctAttendanceSchema }) body: CorrectAttendanceInput) {
    return this.time.correctAttendance(id, body);
  }
}

@Controller('work-sessions')
export class WorkSessionsController {
  constructor(private readonly time: TimeService) {}

  @Get()
  @Can.Anyone()
  list(@Query({ schema: timeQuerySchema }) query: TimeQuery) {
    return this.time.listSessions(query);
  }

  @Post()
  @Can(TimePolicy, 'correct')
  add(@Body({ schema: addSessionSchema }) body: AddSessionInput) {
    return this.time.addSession(body);
  }

  @Post('start')
  @Can.Anyone()
  start(@Body({ schema: startSessionSchema }) body: StartSessionInput) {
    return this.time.startSession(body);
  }

  @Post(':id/stop')
  @Can.Anyone()
  stop(@Param('id', ParseUUIDPipe) id: string, @Body({ schema: stopSessionSchema }) body: StopSessionInput) {
    return this.time.stopSession(id, body);
  }

  @Patch(':id')
  @Can(TimePolicy, 'correct')
  correct(@Param('id', ParseUUIDPipe) id: string, @Body({ schema: correctSessionSchema }) body: CorrectSessionInput) {
    return this.time.correctSession(id, body);
  }
}

@Controller('time-corrections')
export class TimeCorrectionsController {
  constructor(private readonly time: TimeService) {}

  @Get()
  @Can(TimePolicy, 'viewCorrections')
  list(@Query({ schema: timeQuerySchema }) query: TimeQuery) {
    return this.time.listCorrections(query);
  }
}

@Controller('shifts')
export class ShiftsController {
  constructor(private readonly time: TimeService) {}

  @Get()
  @Can.Anyone()
  list(@Query({ schema: timeQuerySchema }) query: TimeQuery) {
    return this.time.listShifts(query);
  }

  @Post()
  @Can(TimePolicy, 'manageShifts')
  create(@Body({ schema: createShiftSchema }) body: CreateShiftInput) {
    return this.time.createShift(body);
  }

  @Delete(':id')
  @HttpCode(204)
  @Can(TimePolicy, 'manageShifts')
  async remove(@Param('id', ParseUUIDPipe) id: string) {
    await this.time.deleteShift(id);
  }
}
