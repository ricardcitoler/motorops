import { Policy } from '@nestjs/authorization';
import { can } from '@motorops/shared';
import type { AuthUser } from '../auth/auth-user.js';

@Policy()
export class AppointmentPolicy {
  view(user: AuthUser | null) {
    return can(user, 'appointments.view');
  }

  manage(user: AuthUser | null) {
    return can(user, 'appointments.manage');
  }
}
