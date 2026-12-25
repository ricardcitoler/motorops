import type { Permission } from '@motorops/shared';
import type { AuthUser } from '../auth/auth-user.js';

/** Marks the permission that was missing: the answer comes trimmed to what belongs to whoever asks ("their" orders). */
const OWN = 'own:';

/**
 * Records which permissions are checked while an answer is looked up. All the code goes through `can(user, permission)`, so what
 * the model reads depends on exactly these, without maintaining a list per tool (docs/adr/0019).
 */
export function recordPermissions(user: AuthUser): Set<string> {
  const used = new Set<string>();
  const granted = [...user.permissions];
  user.permissions = Object.assign([...granted], {
    includes: (p: Permission) => {
      const has = granted.includes(p);
      if (has) used.add(p);
      // Without it only one's own records are seen, which another person without the permission would not see either.
      else if (p.endsWith('.viewAll')) used.add(OWN + p);
      return has;
    },
  });
  return used;
}

/** Whether someone can see today a message that was obtained with those permissions. */
export const canSee = (needs: string[], permissions: readonly string[], mine: boolean) =>
  needs.every((n) => (n.startsWith(OWN) ? mine || permissions.includes(n.slice(OWN.length)) : permissions.includes(n)));
