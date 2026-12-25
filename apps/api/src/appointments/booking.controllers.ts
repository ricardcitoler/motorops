import { Body, Controller, Get, Header, HttpCode, NotFoundException, Param, ParseUUIDPipe, Patch, Post, StreamableFile } from '@nestjs/common';
import { Public } from '@nestjs/authentication';
import { Can, Policy } from '@nestjs/authorization';
import { hours, minutes, Throttle } from '@nestjs/throttler';
import {
  BOOKING_SLUG,
  bookingSettingsSchema,
  can,
  confirmBookingSchema,
  publicBookingSchema,
  rejectBookingSchema,
  type BookingSettingsInput,
  type ConfirmBookingInput,
  type PublicBookingInput,
  type RejectBookingInput,
} from '@motorops/shared';
import type { AuthUser } from '../auth/auth-user.js';
import { AppointmentPolicy } from './appointment.policy.js';
import { BookingService } from './booking.service.js';

@Policy()
export class BookingPolicy {
  settings(user: AuthUser | null) {
    return can(user, 'settings.manage');
  }
}

/** Page where the customer books a time, without a session. The workshop comes from the address, and only if it has booking enabled. */
@Public()
@Controller('public/bookings/:slug')
export class PublicBookingController {
  constructor(private readonly booking: BookingService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  @Throttle({ default: { limit: 30, ttl: minutes(1) } })
  page(@Param('slug') slug: string) {
    return this.booking.publicPage(checked(slug));
  }

  @Get('logo')
  @Header('X-Content-Type-Options', 'nosniff')
  @Header('Cache-Control', 'public, max-age=86400')
  @Throttle({ default: { limit: 60, ttl: minutes(1) } })
  async logo(@Param('slug') slug: string) {
    const { data, mimeType } = await this.booking.publicLogo(checked(slug));
    return new StreamableFile(data, { type: mimeType, length: data.length });
  }

  @Post()
  @Throttle({ default: { limit: 8, ttl: hours(1) } })
  request(@Param('slug') slug: string, @Body({ schema: publicBookingSchema }) body: PublicBookingInput) {
    return this.booking.request(checked(slug), body);
  }
}

const checked = (slug: string) => {
  if (slug.length > 60 || !BOOKING_SLUG.test(slug)) throw new NotFoundException('Page not found');
  return slug;
};

@Controller('booking-requests')
export class BookingRequestsController {
  constructor(private readonly booking: BookingService) {}

  /** The ones awaiting an answer. */
  @Get()
  @Can(AppointmentPolicy, 'manage')
  list() {
    return this.booking.pending();
  }

  @Post(':id/confirm')
  @HttpCode(200)
  @Can(AppointmentPolicy, 'manage')
  confirm(@Param('id', ParseUUIDPipe) id: string, @Body({ schema: confirmBookingSchema }) body: ConfirmBookingInput) {
    return this.booking.confirm(id, body);
  }

  @Post(':id/reject')
  @HttpCode(204)
  @Can(AppointmentPolicy, 'manage')
  reject(@Param('id', ParseUUIDPipe) id: string, @Body({ schema: rejectBookingSchema }) body: RejectBookingInput) {
    return this.booking.reject(id, body);
  }
}

@Controller('booking-settings')
export class BookingSettingsController {
  constructor(private readonly booking: BookingService) {}

  @Get()
  @Can(BookingPolicy, 'settings')
  get() {
    return this.booking.settings();
  }

  @Patch()
  @Can(BookingPolicy, 'settings')
  save(@Body({ schema: bookingSettingsSchema }) body: BookingSettingsInput) {
    return this.booking.saveSettings(body);
  }
}
