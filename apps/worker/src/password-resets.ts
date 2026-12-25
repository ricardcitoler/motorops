import { createHash, randomBytes } from 'node:crypto';
import type { PrismaClient } from '@motorops/db';

export interface ResetMail {
  to: string;
  subject: string;
  text: string;
}

// Both in Spanish and in English: the language each person uses is only known to their browser.
export function resetMail(to: string, name: string, origin: string, token: string): ResetMail {
  return {
    to,
    subject: 'Cambia tu contraseña de MotorOps',
    // The token goes in the fragment (#), which the browser does not send to the server: it is not left in any log.
    text: `Hola, ${name}:\n\nHas pedido una contraseña nueva. Ábrelo antes de una hora:\n${origin}/restablecer#${token}\n\nSi no has sido tú, no hagas nada: tu contraseña sigue siendo la misma.\n\n— English —\n\nYou have asked for a new password. Open the link above within an hour. If it was not you, do nothing: your password stays the same.\n`,
  };
}

export function invitationMail(to: string, organization: string, origin: string, token: string): ResetMail {
  return {
    to,
    subject: `Confirma tu acceso a ${organization} en MotorOps`,
    text: `Hola:\n\n${organization} te ha dado acceso a su taller en MotorOps. Ya tienes cuenta con este email, así que hace falta que lo confirmes tú, eligiendo una contraseña nueva. Será la misma para todos tus talleres. Ábrelo antes de siete días:\n${origin}/restablecer#${token}\n\nSi no lo esperabas, no hagas nada: nadie entrará en ese taller con tu cuenta y tu contraseña sigue siendo la misma.\n\n— English —\n\n${organization} has given you access to its workshop in MotorOps. You already have an account with this email, so you need to confirm it yourself by choosing a new password, which will be the same for all your workshops. Open the link above within seven days. If you were not expecting this, do nothing: nobody will get into that workshop with your account and your password stays the same.\n`,
  };
}

/** Sends the pending requests. The token is created here and only its fingerprint stays in the database; if sending fails, it is retried with another. */
export async function sendPasswordResets(prisma: PrismaClient, send: (mail: ResetMail) => Promise<unknown>, origin: string, now = new Date()) {
  await prisma.passwordReset.deleteMany({ where: { expiresAt: { lt: new Date(now.getTime() - 86_400_000) } } });
  const pending = await prisma.passwordReset.findMany({
    where: { sentAt: null, usedAt: null, expiresAt: { gt: now } },
    include: { user: { select: { email: true, name: true } }, membership: { select: { organization: { select: { name: true } } } } },
    take: 50,
  });
  for (const { id, user, membership } of pending) {
    const token = randomBytes(32).toString('base64url');
    const claimed = await prisma.passwordReset.updateMany({
      where: { id, sentAt: null },
      data: { sentAt: now, tokenHash: createHash('sha256').update(token).digest('hex') },
    });
    if (!claimed.count) continue;
    try {
      await send(membership ? invitationMail(user.email, membership.organization.name, origin, token) : resetMail(user.email, user.name, origin, token));
    } catch (err) {
      await prisma.passwordReset.update({ where: { id }, data: { sentAt: null } });
      console.error('[worker] password recovery', err instanceof Error ? err.message : err);
    }
  }
}
