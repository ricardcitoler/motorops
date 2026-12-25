import { Body, Controller, Get, HttpCode, Post } from '@nestjs/common';
import { CurrentUser, SignInService } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import { minutes, Throttle } from '@nestjs/throttler';
import { twoFactorCodeSchema, twoFactorPasswordSchema, twoFactorProofSchema, type TwoFactorCodeInput, type TwoFactorPasswordInput, type TwoFactorProofInput } from '@motorops/shared';
import type { AuthUser } from './auth-user.js';
import { TwoFactorService } from './two-factor.service.js';

const FEW = { default: { limit: 10, ttl: minutes(15) } };

/** The second factor of one's own account. */
@Controller('auth/two-factor')
export class TwoFactorController {
  constructor(
    private readonly twoFactor: TwoFactorService,
    private readonly signInService: SignInService,
  ) {}

  @Get()
  @Can.Anyone()
  status(@CurrentUser() user: AuthUser) {
    return this.twoFactor.status(user.id);
  }

  @Post('setup')
  @HttpCode(200)
  @Can.Anyone()
  @Throttle(FEW)
  setup(@CurrentUser() user: AuthUser, @Body({ schema: twoFactorPasswordSchema }) body: TwoFactorPasswordInput) {
    return this.twoFactor.setup(user, body.password);
  }

  @Post('enable')
  @HttpCode(200)
  @Can.Anyone()
  @Throttle(FEW)
  async enable(@CurrentUser() user: AuthUser, @Body({ schema: twoFactorCodeSchema }) body: TwoFactorCodeInput) {
    const codes = await this.twoFactor.enable(user, body.code);
    await this.signInService.signIn(user.id, { method: 'password', metadata: { organizationId: user.organizationId } });
    return codes;
  }

  @Post('disable')
  @HttpCode(204)
  @Can.Anyone()
  @Throttle(FEW)
  async disable(@CurrentUser() user: AuthUser, @Body({ schema: twoFactorProofSchema }) body: TwoFactorProofInput) {
    await this.twoFactor.disable(user, body);
  }
}
