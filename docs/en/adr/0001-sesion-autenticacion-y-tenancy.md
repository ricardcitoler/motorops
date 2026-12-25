# ADR 0001: Session, authentication and isolation between workshops

[Castellano](../../adr/0001-sesion-autenticacion-y-tenancy.md) · **English**

Status: accepted (phase 1, December 2026).

## Context

The specification asks for a secure session with an HttpOnly/SameSite cookie, passwords with Argon2id, CSRF protection, per-action RBAC, and a tenant that always comes from the session, never from the client.

## Decision

- **Official Nest 12 packages**: `@nestjs/authentication` (sessions, password hashing, cookie CSRF) and `@nestjs/authorization` (policies, deny by default). Writing our own guards is ruled out: the official ones already cover session fixation, login CSRF, rotation and constant times.
- **Server-side session** stored in PostgreSQL (`sessions` table, `PrismaSessionStore`). The `__Host-sid` cookie is `HttpOnly`, `Secure` and `SameSite=Lax`; the database only stores the SHA-256 of the token. Absolute expiry 14 days, idle expiry 12 hours.
- **Passwords with scrypt** (the package's `PasswordHasher`, OWASP parameters: N=2^17, r=8, p=1), not Argon2id. Both are memory-hard functions recommended by OWASP; scrypt avoids a native dependency and the package migrates hashes when the parameters change (`needsRehash`). Open to review if Argon2id is required.
- **Active workshop in the session**: `metadata.organizationId`, set at login and changed with `POST /auth/organization`, which rotates the token. On every request `SessionAuth.validate()` checks again that the user and their membership of that workshop are still active; if not, the session stops being valid at once.
- **Isolation**: services read the workshop from `AuthenticationContext` and filter every query by it. Access by id uses the composite key `(organizationId, id)`, so an id from another workshop gives a 404, just like one that does not exist. Business tables expose `@@unique([organizationId, id])` so that future relations use composite FKs.
- **Roles** (`ADMIN`, `RECEPTION`, `WORKSHOP_MANAGER`, `MECHANIC`, `ACCOUNTING`) per membership. The permission table lives in `packages/shared` (`PERMISSIONS`) and is used by the API policies and by the web app, which only hides: the API always decides.
- **Web**: the browser talks to the API through a Next rewrite (`/api/v1/*`), same origin, so the cookie is first-party. Server Components forward the cookie to the API to read.
- **CSRF**: `SameSite=Lax`, the package ignores the cookie on writes from another origin, and `app.enableCsrfProtection()` rejects cross-site writes on every route. Trusted origin: `WEB_ORIGIN`.
- **Attempt limit**: `@nestjs/throttler` per IP (300/min) and per email+IP at login (5 every 15 min).

## Consequences and pending work

- The throttler counters are in memory: with more than one instance they must move to Redis.
- Still missing: auditing logins (`AuthenticationEvents`) in `AuditEvent`, password recovery and user management from the UI.
- No claim of regulatory compliance is made.
