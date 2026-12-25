import { Policy } from '@nestjs/authorization';
import { can } from '@motorops/shared';
import type { AuthUser } from '../auth/auth-user.js';

/** Permission per role. The mechanic's "only my work orders" filter and the rules of each transition are in the service. */
@Policy()
export class WorkOrderPolicy {
  view(user: AuthUser | null) {
    return can(user, 'workOrders.view');
  }

  create(user: AuthUser | null) {
    return can(user, 'workOrders.create');
  }

  manage(user: AuthUser | null) {
    return can(user, 'workOrders.manage');
  }

  work(user: AuthUser | null) {
    return can(user, 'workOrders.work');
  }
}
