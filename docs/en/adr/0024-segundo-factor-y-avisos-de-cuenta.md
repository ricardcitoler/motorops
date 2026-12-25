# ADR 0024: Optional second factor and account notices

[Castellano](../../adr/0024-segundo-factor-y-avisos-de-cuenta.md) · **English**

Date: 2026-12-25. Status: accepted.

## Context

With a person's password anyone could get into their account from anywhere, and its owner did not find out if someone changed it.

## Decision

- **A code from an app (TOTP, RFC 6238), optional and per account**, in My account. It is not turned on for anyone nor required. It is calculated with `node:crypto` (`auth/totp.ts`), without new dependencies or outside services. No SMS: they cost money and can be diverted.
- **Turning it on** asks for the password and changes nothing until a code from the newly linked app has been checked. It then closes any sessions that were open without it. **Removing it** asks for the password and a code.
- **Signing in in two steps with nothing half-done on the server:** `/auth/login` answers 401 with `TWO_FACTOR_REQUIRED` if the password is right, and `/auth/login/code` receives email, password and code together. The latter answers the same whatever fails.
- **A code is valid once** (the last step used is stored, with the row locked) and a clock drift of one 30-second step is accepted. After five failures the account stops accepting codes for 15 minutes, whatever IP they come from.
- **Ten recovery codes** of 80 bits and a single use, of which only the hash is stored. They are outside that lock: that way nobody can shut the owner out by failing on purpose.
- **The secret is encrypted with `TOTP_SECRET_KEY`.** Without it, the feature is not offered. If it goes missing or changes later, those who have it on can only use the recovery codes: it is never skipped.
- **Whoever is left without phone or codes** asks an administrator, who removes it in Access. If the account is in another workshop they cannot, for the same reason they cannot change its password, and it falls to whoever runs the server.
- **Email notices** (`AccountNotice`, sent by the worker) when the password changes by any route, when the second factor is turned on or removed, and when a recovery code is used. They always go out: they depend neither on the notice rules nor on consent.

## Consequences

- Recovering the password by email does not remove the second factor.
- MCP keys do not ask for it: they are only created with the session open, and they expire.
- It protects against a stolen password, not against someone who tricks the person into typing the code on a fake page. That would need passkeys.
- There is no way of requiring it for the whole workshop. If it were needed, it would be an option in Settings.
