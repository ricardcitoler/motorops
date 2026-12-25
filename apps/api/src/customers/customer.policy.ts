import { Policy } from '@nestjs/authorization';
import { can } from '@motorops/shared';
import type { AuthUser } from '../auth/auth-user.js';

@Policy()
export class CustomerPolicy {
  // The mechanic does not consult customer records: they will see what they need from their work orders.
  view(user: AuthUser | null) {
    return can(user, 'customers.view');
  }

  manage(user: AuthUser | null) {
    return can(user, 'customers.manage');
  }
}
