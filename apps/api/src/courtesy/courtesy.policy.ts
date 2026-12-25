import { Policy } from '@nestjs/authorization';
import { can } from '@motorops/shared';
import type { AuthUser } from '../auth/auth-user.js';

@Policy()
export class CourtesyPolicy {
  view(user: AuthUser | null) {
    return can(user, 'courtesy.view');
  }

  manage(user: AuthUser | null) {
    return can(user, 'courtesy.manage');
  }

  lend(user: AuthUser | null) {
    return can(user, 'courtesy.lend');
  }
}
