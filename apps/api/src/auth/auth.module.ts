import { Module } from '@nestjs/common';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { PrismaSessionStore } from './prisma-session.store.js';
import { TwoFactorController } from './two-factor.controller.js';
import { TwoFactorService } from './two-factor.service.js';
import { SessionAuth } from './session-auth.provider.js';

@Module({
  controllers: [AuthController, TwoFactorController],
  providers: [AuthService, TwoFactorService, SessionAuth, PrismaSessionStore],
})
export class AuthModule {}
