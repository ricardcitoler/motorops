# Security

[Castellano](../seguridad.md) · **English**

## Controls

| Risk | Control | Where |
| --- | --- | --- |
| Access across workshops | Tenant from the session; queries with `organizationId` and composite keys; someone else's id gives a 404 | services in `apps/api/src/*`, "another workshop" e2e tests in each module |
| Permissions per role | One policy per action (`@Can`); a route without a policy is denied; mechanics only see their own work orders, attendance and sessions | `PERMISSIONS`, `*.policy.ts`, `workOrderScope()` |
| Labour cost and margins | Only `employees.viewCost` sees cost per hour and margin; the cost of parts, only `inventory.viewCost` | DTOs trimmed in the API, not only in the web app |
| Session | `__Host-sid` cookie (HttpOnly, Secure, SameSite), session in PostgreSQL with absolute and idle expiry | `@nestjs/authentication` |
| CSRF | Origin check on requests with a cookie | `enableCsrfProtection` in `setup.ts` |
| Brute force | Limit per user when signed in and per IP on public routes (sign-in, passwords, links); on login and recovery, also per account and place (5 every 15 min) and per account overall (50 per hour), decided by the controller method and not by the URL. The counters live in Redis, shared by all servers | `HttpThrottlerGuard` (`app.module.ts`), `throttler-redis.ts`, `auth.controller.ts`, `test/security.e2e-spec.ts` |
| Passwords and access | A new password, whoever sets it, closes the sessions and revokes the MCP keys and recovery links; your own can only be changed with the current one. Someone who already has an account in another workshop confirms the access from their email and with a different password; until then they cannot get in and their name is not shown | `revokeCredentials` (`auth/credentials.ts`), `memberships.service.ts` |
| Stolen password | Optional second factor (TOTP) with recovery codes, one use per code and a lock per account after five failures; an email to the owner when the password changes, the second factor is touched or a recovery code is used | `auth/two-factor.service.ts`, `account-notices.ts` (worker), ADR 0024 |
| Signatures as images | PNG checked in full before saving it (format, dimensions, uncompressed size and filters) | `isUsableSignature` (`work-orders/signature-image.ts`) |
| Invalid data | Zod schemas for body and query, `ParseUUIDPipe`, pagination capped at 100 | `packages/shared` |
| Repeated requests | Idempotency keys for stock and payments; unique key per event for emails | ADR 0005 and 0006 |
| AI assistant and MCP | Closed tools on top of the same services and permissions as the screens; new records and edits are only proposed, and the person saves them from the web app (ADR 0021); off by default; provider key encrypted; MCP keys stored as a hash, with expiry and a single route; private conversations, and in shared ones each person only sees what their role allows; answers without external images or links | ADR 0018, `assistant/`, `test/assistant.e2e-spec.ts` |
| Traceability | `AuditEvent` for access and roles, time corrections, stock adjustments, acceptances, issued and corrected invoices, payments and resends; only administrators can see it | `/auditoria` |
| Data loss | A daily backup that only counts if it could be restored into a separate database; the last 30 good ones; a warning after 48 hours without one. They are not encrypted, and until a folder is chosen (`pnpm backup:folder`) they stay on the same machine, with a warning on the home page | `infra/backup.sh`, ADR 0023 |
| Browser | CSP: it only loads from and sends to the web app itself, and cannot be embedded in others; in the API, no scripts at all; `nosniff`, `Referrer-Policy: same-origin`. It allows inline scripts, which Next needs | `apps/web/next.config.ts`, `setup.ts`, `e2e/csp.spec.ts`, ADR 0080 |
| Quote link | 256 random bits; it can be answered until it expires and viewed for up to 90 days afterwards | `openLink` (`billing/quotes.service.ts`) |
| Mail | With a user, TLS 1.2 or higher or it is not sent | `apps/worker/src/smtp.ts` |
| Containers | No root or kernel capabilities, no way of gaining them, and exact versions | `Dockerfile`, `infra/*.yml` |

## Phase 6 review (17/12/2026)

Code review focused on isolation between workshops, authorization, session and CSRF, validation, exposure of costs, PDF and email.

- All 80 API routes have a policy. Queries that search by `id` alone check the workshop before using the row.
- The new endpoints (reports, audit log and email tracking) have access tests from another workshop and per role.
- No confirmed vulnerability was found.
- **Added:** security headers in the web app.
- **Dependencies:** `pnpm audit --prod` warns of a ReDoS in `effect` (GHSA-7589-6fvf-x4pw). It comes through Prisma's configuration CLI, not the server, and it processes no user data. It will be solved by updating Prisma.

## Audit of 24/12/2026

Review of what was added since the one of 17/12: six flaws reproduced and fixed, none of them critical, and one open point (WhatsApp number). Details in [auditoria-seguridad.md](auditoria-seguridad.md).

## Known limits of the demo

- **WhatsApp:** the token belongs to the server and each workshop types its own number, so one could enter another's. It must be solved before turning it on.

- **Local infrastructure:** Redis and Mailpit have no authentication. In a real environment they would be on a private network with managed credentials.
- **CSP:** it allows inline scripts (`'unsafe-inline'`), so it stops data from being loaded or sent out, not a script that has already got into the page.
- **HTTPS:** the application does not provide it; opening it outside the machine needs a proxy with a certificate in front.
- **Regulations:** no legal or tax review. It does not claim to comply with data protection, invoicing or working-time regulations.
