import { Policy } from '@nestjs/authorization';
import { can } from '@motorops/shared';
import type { AuthUser } from '../auth/auth-user.js';

/** Clocking in and one's own sessions: any user with an employee record (the service checks it). */
@Policy()
export class TimePolicy {
  correct(user: AuthUser | null) {
    return can(user, 'time.correct');
  }

  manageShifts(user: AuthUser | null) {
    return can(user, 'shifts.manage');
  }

  viewCorrections(user: AuthUser | null) {
    return can(user, 'time.viewAll');
  }
}
