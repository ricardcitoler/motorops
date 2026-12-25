import { Policy } from '@nestjs/authorization';
import { can } from '@motorops/shared';
import type { AuthUser } from '../auth/auth-user.js';

@Policy()
export class BillingPolicy {
  view(user: AuthUser | null) {
    return can(user, 'billing.view');
  }

  manageQuotes(user: AuthUser | null) {
    return can(user, 'quotes.manage');
  }

  manageInvoices(user: AuthUser | null) {
    return can(user, 'invoices.manage');
  }

  managePayments(user: AuthUser | null) {
    return can(user, 'payments.manage');
  }
}
