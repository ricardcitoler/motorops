import { Policy } from '@nestjs/authorization';
import { can } from '@motorops/shared';
import type { AuthUser } from '../auth/auth-user.js';

@Policy()
export class AssistantPolicy {
  use(user: AuthUser | null) {
    return can(user, 'assistant.use');
  }

  configure(user: AuthUser | null) {
    return can(user, 'settings.manage');
  }
}
