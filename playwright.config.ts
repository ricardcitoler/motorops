import { defineConfig } from '@playwright/test';

// Requires the infrastructure up (pnpm infra:up), the database migrated (pnpm db:migrate) and the seed (pnpm db:seed).
try {
  process.loadEnvFile('.env');
} catch {}
// Start mark: the teardown deletes the clock-ins and sessions created from here on.
// A working copy with other ports sets them in its .env.
const WEB = process.env.WEB_ORIGIN ?? 'http://localhost:3000';
const API = process.env.API_URL ?? 'http://localhost:3001';
// The assistant is always tested with a fake model (e2e/fake-ai.mjs), even if the .env has a real one.
// Its port comes from the API's (3001 → 3099), so that two working copies do not share it.
process.env.FAKE_AI_PORT = String(Number(new URL(API).port || 3001) + 98);
process.env.AI_LOCAL_URL = `http://127.0.0.1:${process.env.FAKE_AI_PORT}/v1`;
// The second factor is tested even if the .env has no key.
process.env.TOTP_SECRET_KEY ||= 'solo-para-las-pruebas-de-interfaz';
process.env.E2E_STARTED_AT ??= new Date().toISOString();

export default defineConfig({
  testDir: 'e2e',
  // With more, the development servers cannot cope and some test runs over its time.
  workers: 4,
  // The long walkthrough also asks for its own with test.setTimeout.
  timeout: 60_000,
  // The first visit to each screen is compiled by the development server, and with the machine busy it goes over the default 5 s.
  expect: { timeout: 15_000 },
  globalTeardown: './e2e/teardown.ts',
  use: { baseURL: WEB, trace: 'off' },
  webServer: [
    { command: 'node e2e/fake-ai.mjs', url: `${process.env.AI_LOCAL_URL}/models`, reuseExistingServer: true },
    { command: 'pnpm --filter api dev', url: `${API}/api/v1/health`, reuseExistingServer: true },
    { command: 'pnpm --filter web dev', url: WEB, reuseExistingServer: true },
    // The worker sends the outbox's emails to Mailpit (pnpm infra:up).
    { command: 'pnpm --filter worker dev', wait: { stdout: /listening to queue/ }, stdout: 'pipe' },
  ],
});
