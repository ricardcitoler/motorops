import { Policy } from '@nestjs/authorization';
import { can } from '@motorops/shared';
import type { AuthUser } from '../auth/auth-user.js';

@Policy()
export class CatalogPolicy {
  view(user: AuthUser | null) {
    return can(user, 'catalog.view');
  }

  manage(user: AuthUser | null) {
    return can(user, 'catalog.manage');
  }
}
