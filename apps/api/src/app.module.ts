import { type ExecutionContext, Injectable, Module, StandardSchemaValidationPipe } from '@nestjs/common';
import { APP_FILTER, APP_GUARD, APP_PIPE } from '@nestjs/core';
import { AuthenticationModule } from '@nestjs/authentication';
import { AuthorizationModule } from '@nestjs/authorization';
import { hours, minutes, normalizeIp, ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { normalizeEmail, type AuthUser } from './auth/auth-user.js';
import { AuthController } from './auth/auth.controller.js';
import { AuthModule } from './auth/auth.module.js';
import { CustomersModule } from './customers/customers.module.js';
import { DatabaseModule } from './database/database.module.js';
import { PrismaExceptionFilter } from './database/prisma-exception.filter.js';
import { EmployeesModule } from './employees/employees.module.js';
import { HealthController } from './health/health.controller.js';
import { VehiclesModule } from './vehicles/vehicles.module.js';
import { AppointmentsModule } from './appointments/appointments.module.js';
import { WorkOrdersModule } from './work-orders/work-orders.module.js';
import { JobTemplatesModule } from './job-templates/job-templates.module.js';
import { TimeModule } from './time/time.module.js';
import { InventoryModule } from './inventory/inventory.module.js';
import { BillingModule } from './billing/billing.module.js';
import { ReportsModule } from './reports/reports.module.js';
import { PurchasingModule } from './purchasing/purchasing.module.js';
import { SearchModule } from './search/search.module.js';
import { NotificationsModule } from './notifications/notifications.module.js';
import { StaffNoticesModule } from './staff-notices/staff-notices.module.js';
import { AnalyticsModule } from './analytics/analytics.module.js';
import { CourtesyModule } from './courtesy/courtesy.module.js';
import { CalendarModule } from './calendar/calendar.module.js';
import { AssistantModule } from './assistant/assistant.module.js';
import { AttachmentsModule } from './attachments/attachments.module.js';
import { OrganizationModule } from './organization/organization.module.js';
import { CatalogModule } from './catalog/catalog.module.js';
import { ImportsModule } from './imports/imports.module.js';
import { RedisThrottlerStorage } from './throttler-redis.js';
import { FleetModule } from './fleet/fleet.module.js';

/** Routes limited per account. By method and not by URL: Express accepts `/LOGIN` and `/login/` as the same route. */
const ACCOUNT_ROUTES: (keyof AuthController)[] = ['login', 'loginWithCode', 'forgotPassword'];
const isAccountRoute = (ctx: ExecutionContext) =>
  ctx.getClass() === AuthController && ACCOUNT_ROUTES.includes(ctx.getHandler().name as keyof AuthController);

const noAccount = (ctx: ExecutionContext) => !isAccountRoute(ctx) || !accountEmail(ctx.switchToHttp().getRequest());

const accountEmail = (req: { body?: { email?: unknown } }) =>
  typeof req.body?.email === 'string' ? normalizeEmail(req.body.email) : '';

/** Addresses the web app can be used from: the main one and those in `EXTRA_WEB_ORIGINS` (e.g. the phone's https one), comma-separated. */
export const webOrigins = () => [
  process.env.WEB_ORIGIN ?? 'http://localhost:3000',
  ...(process.env.EXTRA_WEB_ORIGINS ?? '').split(',').map((o) => o.trim().replace(/\/$/, '')).filter(Boolean),
];

/**
 * Counts per user once authentication has verified them, and per IP on public routes (sign-in, passwords and links):
 * a whole workshop usually reaches the internet through a single IP. AI tools (`ai` and `mcp` contexts) run inside
 * an HTTP request that has already counted.
 */
@Injectable()
class HttpThrottlerGuard extends ThrottlerGuard {
  protected override async getTracker(req: { user?: AuthUser | null; ip: string }) {
    return req.user ? `user:${req.user.id}` : super.getTracker(req);
  }

  protected override async shouldSkip(context: ExecutionContext) {
    return context.getType() !== 'http';
  }
}

/**
 * In a separate module so that the limit goes after authentication: in AppModule it would run earlier and there would be no user yet.
 * ponytail: a 401 on a private route no longer counts towards the limit (it costs one read by key); if they need slowing down, do it in the proxy.
 */
@Module({ providers: [{ provide: APP_GUARD, useClass: HttpThrottlerGuard }] })
class RateLimitModule {}

@Module({
  imports: [
    ThrottlerModule.forRoot({
      // In development and tests, in memory: each run starts from zero.
      storage: process.env.NODE_ENV === 'production' && process.env.REDIS_URL ? RedisThrottlerStorage.connect(process.env.REDIS_URL) : undefined,
      throttlers: [
        { name: 'default', ttl: minutes(1), limit: 300 },
        {
          name: 'account',
          ttl: minutes(15),
          limit: 5,
          // Only sign-in and password recovery: other routes with an email in the body (customers) do not count as attempts.
          skipIf: noAccount,
          getTracker: (req) => `${accountEmail(req)}|${normalizeIp(req.ip)}`,
        },
        // The same wherever it comes from: it slows down whoever spreads attempts over many addresses. It is high because a third party could also
        // use it up so that the person cannot sign in for a while (sessions already open keep working).
        { name: 'accountTotal', ttl: hours(1), limit: 50, skipIf: noAccount, getTracker: accountEmail },
      ],
    }),
    // Order matters: authentication, rate limit and authorization.
    AuthenticationModule.forRoot({
      session: { absoluteTtl: '14d', idleTtl: '12h', trustedOrigins: webOrigins() },
    }),
    RateLimitModule,
    AuthorizationModule.forRoot(),
    DatabaseModule,
    AuthModule,
    CustomersModule,
    VehiclesModule,
    EmployeesModule,
    AppointmentsModule,
    CalendarModule,
    WorkOrdersModule,
    JobTemplatesModule,
    TimeModule,
    InventoryModule,
    BillingModule,
    PurchasingModule,
    ReportsModule,
    SearchModule,
    NotificationsModule,
    StaffNoticesModule,
    AnalyticsModule,
    CourtesyModule,
    CatalogModule,
    FleetModule,
    OrganizationModule,
    AttachmentsModule,
    ImportsModule,
    AssistantModule,
  ],
  controllers: [HealthController],
  providers: [
    { provide: APP_PIPE, useValue: new StandardSchemaValidationPipe() },
    { provide: APP_FILTER, useClass: PrismaExceptionFilter },
  ],
})
export class AppModule {}
