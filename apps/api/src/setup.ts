import { type INestApplication, VersioningType } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { NextFunction, Request, Response } from 'express';
import { webOrigins } from './app.module.js';
import { errorLanguage } from './i18n/error-language.js';

/** Configuration shared by main.ts and the e2e tests. */
export function configureApp(app: INestApplication) {
  // The web app (apps/web/server.mjs) sets X-Forwarded-For to the real IP: req.ip, and with it the sign-in limit,
  // is the client's and not the web server's. Only local or internal network proxies are trusted.
  (app as NestExpressApplication).set('trust proxy', process.env.TRUST_PROXY ?? 'loopback, uniquelocal');
  // What the API returns is data and files, never pages: even if something uploaded came to be read as one, it does not run anything.
  // `frame-ancestors 'self'`: the web app shows the contract PDF inside its page.
  (app as NestExpressApplication).disable('x-powered-by');
  app.use((req: Request, res: Response, next: NextFunction) => {
    if (!req.path.startsWith('/api/docs')) res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'self'");
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'same-origin');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-site');
    next();
  });
  app.use(errorLanguage);
  app.setGlobalPrefix('api');
  app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
  app.enableCors({ origin: webOrigins(), credentials: true });
  app.enableCsrfProtection({ trustedOrigins: webOrigins() });
  return app;
}
