import { Module } from '@nestjs/common';
import { AppointmentPolicy } from '../appointments/appointment.policy.js';
import { CalendarEventsController, GoogleCalendarController } from './calendar.controller.js';
import { CalendarEventsService } from './calendar-events.service.js';
import { GoogleCalendarService } from './google-calendar.service.js';

@Module({
  controllers: [CalendarEventsController, GoogleCalendarController],
  providers: [CalendarEventsService, GoogleCalendarService, AppointmentPolicy],
})
export class CalendarModule {}
