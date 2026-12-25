import { Policy } from '@nestjs/authorization';
import { can } from '@motorops/shared';
import type { AuthUser } from '../auth/auth-user.js';

@Policy()
export class OffersPolicy {
  view(user: AuthUser | null) {
    return can(user, 'offers.view');
  }

  manage(user: AuthUser | null) {
    return can(user, 'offers.manage');
  }
}
