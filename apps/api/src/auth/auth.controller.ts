import { Body, Controller, Get, HttpCode, Post, UnauthorizedException, UnprocessableEntityException } from '@nestjs/common';
import { CurrentUser, Public, SignInService } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import { hours, minutes, Throttle } from '@nestjs/throttler';
import {
  changePasswordSchema,
  forgotPasswordSchema,
  loginCodeSchema,
  loginSchema,
  resetPasswordSchema,
  switchOrganizationSchema,
  TWO_FACTOR_REQUIRED,
  type ChangePasswordInput,
  type ForgotPasswordInput,
  type LoginCodeInput,
  type LoginInput,
  type ResetPasswordInput,
  type SwitchOrganizationInput,
} from '@motorops/shared';
import type { AuthUser } from './auth-user.js';
import { AuthService } from './auth.service.js';
import { BAD_CODE, TwoFactorService } from './two-factor.service.js';

@Controller()
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly signInService: SignInService,
    private readonly twoFactor: TwoFactorService,
  ) {}

  @Public()
  @Throttle({ default: { limit: 30, ttl: minutes(15) }, account: { limit: 5, ttl: minutes(15) } })
  @Post('auth/login')
  @HttpCode(204)
  async login(@Body({ schema: loginSchema }) body: LoginInput) {
    const { userId, organizationId } = await this.authService.verifyLogin(
      body.email,
      body.password,
      body.organizationId,
    );
    if (await this.twoFactor.isEnabled(userId)) throw new UnauthorizedException({ code: TWO_FACTOR_REQUIRED, message: 'The second factor code is missing' });
    await this.signInService.signIn(userId, { method: 'password', metadata: { organizationId } });
  }

  /** Second step: it checks the password again, so nothing is left half done on the server between the two steps. Whatever fails, the answer is the same. */
  @Public()
  @Throttle({ default: { limit: 30, ttl: minutes(15) }, account: { limit: 5, ttl: minutes(15) } })
  @Post('auth/login/code')
  @HttpCode(204)
  async loginWithCode(@Body({ schema: loginCodeSchema }) body: LoginCodeInput) {
    const login = await this.authService.verifyLogin(body.email, body.password, body.organizationId).catch((err: unknown) => {
      if (err instanceof UnauthorizedException) return null;
      throw err;
    });
    if (!login || !(await this.twoFactor.verify(login.userId, login.organizationId, body.code))) throw new UnprocessableEntityException(BAD_CODE);
    await this.signInService.signIn(login.userId, { method: 'password', metadata: { organizationId: login.organizationId } });
  }

  @Can.Anyone()
  @Post('auth/logout')
  @HttpCode(204)
  async logout() {
    await this.signInService.signOut();
  }

  /** Changes one's own password: closes the other sessions and keeps this one open with a new token. */
  @Can.Anyone()
  @Throttle({ default: { limit: 10, ttl: minutes(15) } })
  @Post('auth/password')
  @HttpCode(204)
  async changePassword(@CurrentUser() user: AuthUser, @Body({ schema: changePasswordSchema }) body: ChangePasswordInput) {
    await this.authService.changePassword(user.id, body);
    await this.signInService.signIn(user.id, { method: 'password', metadata: { organizationId: user.organizationId } });
  }

  /** Always answers the same, whether or not the user exists: it is no use for finding out who has an account. */
  @Public()
  @Throttle({ default: { limit: 10, ttl: minutes(15) }, account: { limit: 3, ttl: minutes(15) }, accountTotal: { limit: 10, ttl: hours(1) } })
  @Post('auth/forgot-password')
  @HttpCode(204)
  async forgotPassword(@Body({ schema: forgotPasswordSchema }) body: ForgotPasswordInput) {
    await this.authService.requestPasswordReset(body.email);
  }

  @Public()
  @Throttle({ default: { limit: 10, ttl: minutes(15) } })
  @Post('auth/reset-password')
  @HttpCode(204)
  async resetPassword(@Body({ schema: resetPasswordSchema }) body: ResetPasswordInput) {
    await this.authService.resetPassword(body);
  }

  /** Changes the session's active workshop, rotating the token. */
  @Can.Anyone()
  @Post('auth/organization')
  @HttpCode(204)
  async switchOrganization(
    @CurrentUser() user: AuthUser,
    @Body({ schema: switchOrganizationSchema }) body: SwitchOrganizationInput,
  ) {
    const { organizationId } = await this.authService.activeMembership(user.id, body.organizationId);
    await this.signInService.rotateSession({ metadata: { organizationId } });
  }

  @Can.Anyone()
  @Get('me')
  me(@CurrentUser() user: AuthUser) {
    return this.authService.me(user);
  }
}
