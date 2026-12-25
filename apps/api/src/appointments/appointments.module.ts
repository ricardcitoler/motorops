import { Module } from '@nestjs/common';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { AppointmentPolicy } from './appointment.policy.js';
import { AppointmentsController } from './appointments.controller.js';
import { AppointmentsService } from './appointments.service.js';
import { AgendaEmployeesController, LiftsController } from './lifts.controller.js';
import { BookingPolicy, BookingRequestsController, BookingSettingsController, PublicBookingController } from './booking.controllers.js';
import { BookingService } from './booking.service.js';
import { LiftsService } from './lifts.service.js';

@Module({
  imports: [NotificationsModule],
  controllers: [AppointmentsController, LiftsController, AgendaEmployeesController, BookingRequestsController, BookingSettingsController, PublicBookingController],
  providers: [AppointmentsService, LiftsService, BookingService, AppointmentPolicy, BookingPolicy],
  exports: [AppointmentsService],
})
export class AppointmentsModule {}
