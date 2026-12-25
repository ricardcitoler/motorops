import { Policy } from '@nestjs/authorization';
import { can } from '@motorops/shared';
import type { AuthUser } from '../auth/auth-user.js';

@Policy()
export class ReportsPolicy {
  /** All roles: each block of the overview is trimmed by permissions. */
  overview(user: AuthUser | null) {
    return !!user;
  }

  utilization(user: AuthUser | null) {
    return can(user, 'time.viewAll');
  }

  /** Received invoices, moreover, only with the purchasing permission (the service trims them). */
  advisorExport(user: AuthUser | null) {
    return can(user, 'billing.view');
  }

  audit(user: AuthUser | null) {
    return can(user, 'audit.view');
  }
}
