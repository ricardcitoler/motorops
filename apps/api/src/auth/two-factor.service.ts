import { ConflictException, Injectable, ServiceUnavailableException, UnprocessableEntityException } from '@nestjs/common';
import { PasswordHasher } from '@nestjs/authentication';
import { decryptSecret, encryptSecret } from '@motorops/db';
import type { TwoFactorProofInput, TwoFactorSetupDto, TwoFactorStatusDto } from '@motorops/shared';
import QRCode from 'qrcode';
import { PrismaService } from '../database/prisma.service.js';
import type { AuthUser } from './auth-user.js';
import { notifyAccount } from './credentials.js';
import { hashRecoveryCode, matchTotp, newRecoveryCode, newSecret } from './totp.js';

const RECOVERY_CODES = 10;
const MAX_FAILURES = 5;
const LOCK_MS = 15 * 60_000;

/** Encrypts the stored secrets. Without it, enabling is not offered; whoever already has it can still use their recovery codes. */
const serverKey = () => process.env.TOTP_SECRET_KEY || null;

/** Always the same text: it does not say whether the password or the code failed, or whether they have to wait. */
export const BAD_CODE = 'The code is not valid. Wait for the next one or use a recovery code. After five failures you have to wait 15 minutes';

/** Optional second factor for each account (docs/adr/0024). It belongs to the person, not the workshop. */
@Injectable()
export class TwoFactorService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly passwordHasher: PasswordHasher,
  ) {}

  async status(userId: string): Promise<TwoFactorStatusDto> {
    const row = await this.prisma.client.twoFactor.findUnique({ where: { userId } });
    return { available: !!serverKey(), enabled: !!row?.enabledAt, recoveryCodesLeft: row?.enabledAt ? row.recoveryHashes.length : 0 };
  }

  async isEnabled(userId: string) {
    return !!(await this.prisma.client.twoFactor.findUnique({ where: { userId } }))?.enabledAt;
  }

  /** Prepares a new secret. It does not change how one signs in until `enable` checks a code. */
  async setup(user: AuthUser, password: string): Promise<TwoFactorSetupDto> {
    const key = serverKey();
    if (!key) throw new ServiceUnavailableException('The second factor is not available on this server');
    await this.assertPassword(user.id, password);
    if (await this.isEnabled(user.id)) throw new ConflictException('You have already turned on the second factor');
    const secret = newSecret();
    // If it was enabled from another window in the meantime, the primary key prevents overwriting it.
    await this.prisma.client.$transaction([
      this.prisma.client.twoFactor.deleteMany({ where: { userId: user.id, enabledAt: null } }),
      this.prisma.client.twoFactor.create({ data: { userId: user.id, secret: encryptSecret(secret, key) } }),
    ]);
    const uri = `otpauth://totp/${encodeURIComponent(`MotorOps:${user.email}`)}?secret=${secret}&issuer=MotorOps`;
    return { secret, qr: await QRCode.toDataURL(uri, { errorCorrectionLevel: 'M', margin: 2, scale: 6 }) };
  }

  /** Enables it if the code comes from the app just linked, and closes sessions opened without it. Recovery codes are only seen here. */
  async enable(user: AuthUser, code: string) {
    if ((await this.check(user.id, code, false)) !== 'totp') throw new UnprocessableEntityException(BAD_CODE);
    const recoveryCodes = Array.from({ length: RECOVERY_CODES }, newRecoveryCode);
    await this.prisma.client.$transaction(async (tx) => {
      const { count } = await tx.twoFactor.updateMany({ where: { userId: user.id, enabledAt: null }, data: { enabledAt: new Date(), recoveryHashes: recoveryCodes.map(hashRecoveryCode) } });
      if (!count) throw new ConflictException('You have already turned on the second factor');
      await tx.authSession.deleteMany({ where: { userId: user.id } });
      await tx.auditEvent.create({ data: { organizationId: user.organizationId, actorUserId: user.id, action: 'twoFactor.enable', resourceType: 'User', resourceId: user.id } });
      await notifyAccount(tx, user.id, 'TWO_FACTOR_ON');
    });
    return { recoveryCodes: recoveryCodes.map((c) => c.match(/.{4}/g)!.join('-')) };
  }

  async disable(user: AuthUser, { password, code }: TwoFactorProofInput) {
    await this.assertPassword(user.id, password);
    if (!(await this.verify(user.id, user.organizationId, code))) throw new UnprocessableEntityException(BAD_CODE);
    await this.prisma.client.$transaction(async (tx) => {
      const { count } = await tx.twoFactor.deleteMany({ where: { userId: user.id } });
      if (!count) return;
      await tx.auditEvent.create({ data: { organizationId: user.organizationId, actorUserId: user.id, action: 'twoFactor.disable', resourceType: 'User', resourceId: user.id } });
      await notifyAccount(tx, user.id, 'TWO_FACTOR_OFF');
    });
  }

  /** App or recovery code. Using a recovery one is kept in the audit log and notified by email. */
  async verify(userId: string, organizationId: string, code: string) {
    return !!(await this.check(userId, code, true, organizationId));
  }

  /**
   * Spends the code if it is good. With the row locked, so that the same code is not valid twice and many cannot be tried at once.
   * Failures count per account and not per IP. Recovery codes are not blocked: they are 80 bits, and that way nobody locks the owner out by failing on purpose.
   */
  private check(userId: string, input: string, enabled: boolean, organizationId?: string): Promise<'totp' | 'recovery' | null> {
    const code = input.replace(/[\s-]/g, '').toUpperCase();
    return this.prisma.client.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT 1 FROM "TwoFactor" WHERE "userId" = ${userId}::uuid FOR UPDATE`;
      const row = await tx.twoFactor.findUnique({ where: { userId } });
      if (!row || !!row.enabledAt !== enabled) return null;
      const now = Date.now();
      if (!/^\d{6}$/.test(code)) {
        const hash = hashRecoveryCode(code);
        if (!organizationId || !row.recoveryHashes.includes(hash)) return null;
        await tx.twoFactor.update({ where: { userId }, data: { recoveryHashes: row.recoveryHashes.filter((h) => h !== hash) } });
        await tx.auditEvent.create({ data: { organizationId, actorUserId: userId, action: 'twoFactor.recovery', resourceType: 'User', resourceId: userId } });
        await notifyAccount(tx, userId, 'RECOVERY_CODE_USED');
        return 'recovery';
      }
      if (row.lockedUntil && row.lockedUntil.getTime() > now) return null;
      const secret = this.read(row.secret);
      if (!secret) return null;
      const step = matchTotp(secret, code, now, row.lastStep);
      if (step === null) {
        const locked = row.failures + 1 >= MAX_FAILURES;
        await tx.twoFactor.update({ where: { userId }, data: locked ? { failures: 0, lockedUntil: new Date(now + LOCK_MS) } : { failures: { increment: 1 } } });
        return null;
      }
      await tx.twoFactor.update({ where: { userId }, data: { lastStep: step, failures: 0, lockedUntil: null } });
      return 'totp';
    });
  }

  /** null if the server key is missing or has changed: then only recovery codes are valid; it is never skipped. */
  private read(encrypted: string) {
    const key = serverKey();
    try {
      return key && decryptSecret(encrypted, key);
    } catch {
      return null;
    }
  }

  private async assertPassword(userId: string, password: string) {
    const user = await this.prisma.client.user.findUniqueOrThrow({ where: { id: userId } });
    if (!(await this.passwordHasher.verify(password, user.passwordHash))) throw new UnprocessableEntityException('The current password is not right');
  }
}
