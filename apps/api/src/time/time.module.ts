import { Module } from '@nestjs/common';
import { AttendanceController, ShiftsController, TimeCorrectionsController, WorkdayController, WorkSessionsController } from './time.controller.js';
import { TimeOffController } from './time-off.controller.js';
import { TimeOffService } from './time-off.service.js';
import { TimePolicy } from './time.policy.js';
import { TimeService } from './time.service.js';

@Module({
  controllers: [WorkdayController, AttendanceController, WorkSessionsController, TimeCorrectionsController, ShiftsController, TimeOffController],
  providers: [TimeService, TimeOffService, TimePolicy],
})
export class TimeModule {}
