import { Policy } from '@nestjs/authorization';
import { can } from '@motorops/shared';
import type { AuthUser } from '../auth/auth-user.js';

@Policy()
export class MembershipPolicy {
  manage(user: AuthUser | null) {
    return can(user, 'users.manage');
  }
}
