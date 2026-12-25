// Exports the OpenAPI contract to docs/openapi.json (the one /api/docs serves). It uses the compiled API: run pnpm build first.
import { writeFileSync } from 'node:fs';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from '../dist/app.module.js';
import { configureApp } from '../dist/setup.js';

const app = configureApp(await NestFactory.create(AppModule, { logger: ['error'] }));
await app.init();
const doc = SwaggerModule.createDocument(app, new DocumentBuilder().setTitle('MotorOps API').setVersion('1').addCookieAuth('__Host-sid').build());
writeFileSync('../../docs/openapi.json', `${JSON.stringify(doc, null, 2)}\n`);
await app.close();
console.log(`docs/openapi.json: ${Object.keys(doc.paths).length} routes`);
