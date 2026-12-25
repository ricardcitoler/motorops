import { Policy } from '@nestjs/authorization';
import { can } from '@motorops/shared';
import type { AuthUser } from '../auth/auth-user.js';

@Policy()
export class EmployeePolicy {
  view(user: AuthUser | null) {
    return can(user, 'employees.view');
  }

  manage(user: AuthUser | null) {
    return can(user, 'employees.manage');
  }
}
