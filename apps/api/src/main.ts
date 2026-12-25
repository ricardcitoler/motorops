import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module.js';
import { configureApp } from './setup.js';

// Loads ../../.env if it exists (local development); in production the variables come from the environment.
try {
  process.loadEnvFile('../../.env');
} catch {}

async function bootstrap() {
  // rawBody: the signature of WhatsApp webhooks is checked against the body exactly as it arrives.
  const app = configureApp(await NestFactory.create(AppModule, { rawBody: true }));

  if (process.env.NODE_ENV !== 'production') {
    const doc = SwaggerModule.createDocument(
      app,
      new DocumentBuilder().setTitle('MotorOps API').setVersion('1').addCookieAuth('__Host-sid').build(),
    );
    SwaggerModule.setup('api/docs', app, doc);
  }

  // The web app reuses its connections and drops them after 5 s, the same as Node here: if the API closes first, the request
  // on its way is lost (ECONNRESET). With more margin, the web app always closes first.
  app.getHttpServer().keepAliveTimeout = 65_000;
  // Local only unless told otherwise (the containerised demo uses API_HOST=0.0.0.0).
  await app.listen(process.env.API_PORT ?? 3001, process.env.API_HOST ?? '127.0.0.1');
}
await bootstrap();
