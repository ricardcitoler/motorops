import { Policy } from '@nestjs/authorization';
import { can } from '@motorops/shared';
import type { AuthUser } from '../auth/auth-user.js';

@Policy()
export class FleetPolicy {
  view(user: AuthUser | null) {
    return can(user, 'fleet.view');
  }

  manage(user: AuthUser | null) {
    return can(user, 'fleet.manage');
  }

  /** Create, work on and close machine repairs and maintenance. */
  service(user: AuthUser | null) {
    return can(user, 'fleet.service');
  }

  viewContracts(user: AuthUser | null) {
    return can(user, 'fleet.viewContracts');
  }

  /** Check the machine on delivery and on return: whoever handles the contracts or works on the machines. */
  handover(user: AuthUser | null) {
    return can(user, 'fleet.viewContracts') && (can(user, 'fleet.contracts') || can(user, 'fleet.service'));
  }

  contracts(user: AuthUser | null) {
    return can(user, 'fleet.contracts');
  }
}
