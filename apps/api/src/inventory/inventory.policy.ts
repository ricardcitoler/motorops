import { Policy } from '@nestjs/authorization';
import { can } from '@motorops/shared';
import type { AuthUser } from '../auth/auth-user.js';

/** Permission per role. The service filters that the mechanic only touches parts of their own work orders. */
@Policy()
export class InventoryPolicy {
  view(user: AuthUser | null) {
    return can(user, 'inventory.view');
  }

  manage(user: AuthUser | null) {
    return can(user, 'inventory.manage');
  }

  adjust(user: AuthUser | null) {
    return can(user, 'inventory.adjust');
  }

  parts(user: AuthUser | null) {
    return can(user, 'workOrders.parts');
  }

  viewParts(user: AuthUser | null) {
    return can(user, 'workOrders.view');
  }
}
