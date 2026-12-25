import type { PrismaClient } from '@motorops/db';
import type { ResetMail } from './password-resets.js';

// In Spanish and in English: the language each person uses is only known to their browser.
const NOTICES: Record<string, { subject: string; what: string; en: string }> = {
  PASSWORD_CHANGED: { subject: 'Se ha cambiado tu contraseña de MotorOps', what: 'Se ha cambiado la contraseña de tu cuenta de MotorOps y se han cerrado las sesiones que había abiertas', en: 'The password of your MotorOps account has been changed and its open sessions have been closed' },
  TWO_FACTOR_ON: { subject: 'Has activado el segundo factor en MotorOps', what: 'Se ha activado el segundo factor en tu cuenta de MotorOps. Desde ahora, al entrar te pedirá también un código', en: 'The second factor has been turned on in your MotorOps account. From now on, logging in will also ask for a code' },
  TWO_FACTOR_OFF: { subject: 'Se ha quitado el segundo factor de tu cuenta de MotorOps', what: 'Se ha quitado el segundo factor de tu cuenta de MotorOps. Desde ahora se entra solo con la contraseña', en: 'The second factor has been removed from your MotorOps account. From now on, only the password is needed to log in' },
  RECOVERY_CODE_USED: { subject: 'Se ha usado un código de recuperación en MotorOps', what: 'Se ha usado uno de los códigos de recuperación de tu cuenta de MotorOps. Ese código ya no vale', en: 'One of the recovery codes of your MotorOps account has been used. That code is no longer valid' },
};

/** Account security notices (docs/adr/0024). They always go out: they depend neither on notification rules nor on consent. */
export async function sendAccountNotices(prisma: PrismaClient, send: (mail: ResetMail) => Promise<unknown>, origin: string, now = new Date()) {
  // After a day without being able to send it, the notice is no longer useful as an alarm.
  await prisma.accountNotice.deleteMany({ where: { createdAt: { lt: new Date(now.getTime() - 86_400_000) } } });
  const due = await prisma.accountNotice.findMany({
    where: { nextAt: { lte: now } },
    include: { user: { select: { email: true, name: true, memberships: { where: { active: true }, orderBy: { createdAt: 'asc' }, take: 1, select: { organization: { select: { timezone: true } } } } } } },
    orderBy: { createdAt: 'asc' },
    take: 50,
  });
  for (const { id, kind, createdAt, user } of due) {
    const { subject, what, en } = NOTICES[kind];
    const when = (locale: string) => createdAt.toLocaleString(locale, { dateStyle: 'long', timeStyle: 'short', timeZone: user.memberships[0]?.organization.timezone ?? 'Europe/Madrid' });
    try {
      await send({
        to: user.email,
        subject,
        text: `Hola, ${user.name}:\n\n${what}.\nFecha: ${when('es-ES')}.\n\nSi has sido tú, no tienes que hacer nada. Si no, pon una contraseña nueva ahora y avisa a quien administra tu taller:\n${origin}/recuperar\n\n— English —\n\n${en}.\nDate: ${when('en-GB')}.\n\nIf it was you, there is nothing to do. If not, set a new password now with the link above and tell whoever manages your workshop.\n`,
      });
      await prisma.accountNotice.deleteMany({ where: { id } });
    } catch (err) {
      await prisma.accountNotice.updateMany({ where: { id }, data: { nextAt: new Date(now.getTime() + 10 * 60_000) } });
      console.error('[worker] account notice', err instanceof Error ? err.message : err);
    }
  }
}
