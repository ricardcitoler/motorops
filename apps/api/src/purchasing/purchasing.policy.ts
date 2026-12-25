import { Policy } from '@nestjs/authorization';
import { can } from '@motorops/shared';
import type { AuthUser } from '../auth/auth-user.js';

@Policy()
export class PurchasingPolicy {
  view(user: AuthUser | null) {
    return can(user, 'purchases.view');
  }

  manage(user: AuthUser | null) {
    return can(user, 'purchases.manage');
  }

  managePayables(user: AuthUser | null) {
    return can(user, 'payables.manage');
  }
}
