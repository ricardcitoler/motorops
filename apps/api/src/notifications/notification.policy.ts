import { Policy } from '@nestjs/authorization';
import { can } from '@motorops/shared';
import type { AuthUser } from '../auth/auth-user.js';

@Policy()
export class NotificationPolicy {
  view(user: AuthUser | null) {
    return can(user, 'notifications.view');
  }

  manage(user: AuthUser | null) {
    return can(user, 'notifications.manage');
  }

  consent(user: AuthUser | null) {
    return can(user, 'notifications.consent');
  }

  retry(user: AuthUser | null) {
    return can(user, 'notifications.retry');
  }
}
