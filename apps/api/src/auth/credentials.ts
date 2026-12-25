import type { Prisma } from '@motorops/db';

/** With a new password its owner is told by email and everything the old one opened expires: sessions, MCP keys and pending recovery links. Those to confirm an access stay: they already require setting another. */
export async function revokeCredentials(tx: Prisma.TransactionClient, userId: string) {
  await tx.authSession.deleteMany({ where: { userId } });
  await tx.mcpKey.deleteMany({ where: { userId } });
  await tx.passwordReset.updateMany({ where: { userId, usedAt: null, membershipId: null }, data: { usedAt: new Date() } });
  await notifyAccount(tx, userId, 'PASSWORD_CHANGED');
}

export type AccountNoticeKind = 'PASSWORD_CHANGED' | 'TWO_FACTOR_ON' | 'TWO_FACTOR_OFF' | 'RECOVERY_CODE_USED';

/** Records a security notice for the account owner; the worker sends it. */
export const notifyAccount = (tx: Prisma.TransactionClient, userId: string, kind: AccountNoticeKind) => tx.accountNotice.create({ data: { userId, kind } });
