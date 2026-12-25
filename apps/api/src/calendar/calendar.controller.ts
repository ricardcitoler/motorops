import { Body, Controller, Delete, Get, HttpCode, Logger, Param, ParseUUIDPipe, Patch, Post, Query, Redirect } from '@nestjs/common';
import { Can } from '@nestjs/authorization';
import {
  appointmentQuerySchema,
  createCalendarEventSchema,
  updateCalendarEventSchema,
  updateGoogleCalendarSchema,
  type AppointmentQuery,
  type CreateCalendarEventInput,
  type UpdateCalendarEventInput,
  type UpdateGoogleCalendarInput,
} from '@motorops/shared';
import { AppointmentPolicy } from '../appointments/appointment.policy.js';
import { CalendarEventsService } from './calendar-events.service.js';
import { GoogleCalendarService } from './google-calendar.service.js';

@Controller('calendar-events')
export class CalendarEventsController {
  constructor(private readonly events: CalendarEventsService) {}

  @Get()
  @Can(AppointmentPolicy, 'view')
  list(@Query({ schema: appointmentQuerySchema }) query: AppointmentQuery) {
    return this.events.list(query);
  }

  @Post()
  @Can(AppointmentPolicy, 'manage')
  create(@Body({ schema: createCalendarEventSchema }) body: CreateCalendarEventInput) {
    return this.events.create(body);
  }

  @Patch(':id')
  @Can(AppointmentPolicy, 'manage')
  update(@Param('id', ParseUUIDPipe) id: string, @Body({ schema: updateCalendarEventSchema }) body: UpdateCalendarEventInput) {
    return this.events.update(id, body);
  }

  @Delete(':id')
  @HttpCode(204)
  @Can(AppointmentPolicy, 'manage')
  async remove(@Param('id', ParseUUIDPipe) id: string) {
    await this.events.remove(id);
  }
}

/** Each user links and adjusts their own. */
@Controller('google-calendar')
export class GoogleCalendarController {
  private readonly logger = new Logger(GoogleCalendarController.name);

  constructor(private readonly google: GoogleCalendarService) {}

  @Get()
  @Can(AppointmentPolicy, 'view')
  get() {
    return this.google.get();
  }

  @Get('connect')
  @Redirect()
  @Can(AppointmentPolicy, 'view')
  connect() {
    return { url: this.google.connectUrl() };
  }

  /** Google sends the user's browser back here, so it always ends in the calendar with the result. */
  @Get('callback')
  @Redirect()
  @Can(AppointmentPolicy, 'view')
  async callback(@Query('code') code?: string, @Query('state') state?: string) {
    let result = 'cancelado';
    if (typeof code === 'string' && typeof state === 'string') {
      try {
        await this.google.connect(code, state);
        result = 'vinculado';
      } catch (error) {
        this.logger.warn(error instanceof Error ? error.message : error);
        result = 'error';
      }
    }
    return { url: `${process.env.WEB_ORIGIN ?? 'http://localhost:3000'}/agenda?google=${result}` };
  }

  @Patch()
  @Can(AppointmentPolicy, 'view')
  update(@Body({ schema: updateGoogleCalendarSchema }) body: UpdateGoogleCalendarInput) {
    return this.google.update(body);
  }

  @Delete()
  @HttpCode(204)
  @Can(AppointmentPolicy, 'view')
  async disconnect() {
    await this.google.disconnect();
  }
}
