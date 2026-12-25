# ADR 0080: Security before opening it to other workshops

[Castellano](../../adr/0080-antes-de-abrirlo-a-otros-talleres.md) · **English**

Date: 2026-12-25. Status: accepted.

## Context

The audit ([auditoria-seguridad.md](../auditoria-seguridad.md)) left several improvements pending that were not flaws with a single workshop on its own machine, but are worth having before opening the application to others. They had to be made without new services or external accounts, and without getting in the way of whoever uses it at `http://localhost`.

## Decision

- **CSP of the web app** (`apps/web/next.config.ts`): it only loads from and sends to the web app itself. A foreign script is not downloaded, and one that slips in cannot send data out with `fetch`, images or forms. **Inline scripts are still allowed**: Next sends its own that way and, with pages prepared at build time (`cacheComponents`), it cannot give them a single-use number. Removing that exception would mean generating every page in full on every visit.
- **API headers** (`src/setup.ts`): nothing it returns runs scripts or can be embedded in another site, and it does not say what it is built with. Without `helmet`: they are four headers.
- **No HSTS or `upgrade-insecure-requests`:** they would break use over `http`. When it goes on the internet, HSTS belongs in the proxy that carries the certificate.
- **Shared rate limits** (`src/throttler-redis.ts`): the counters go to Redis, which was already there, so they hold for all servers and survive a restart. If Redis fails, each server counts in its own memory. In development and tests they stay in memory.
- **Limit per account wherever it comes from:** besides the 5 attempts every 15 minutes per email and IP, 50 per hour per email. A third party can use them up so that the person cannot get in for a while; open sessions carry on, and that is why the limit is high.
- **Encrypted mail:** with `SMTP_USER` and `SMTP_PASSWORD` the connection requires TLS 1.2 or higher; if the server does not encrypt, nothing is sent. Without a user it is still Mailpit.
- **The quote link expires for viewing** 90 days after it lapses or is answered, along with its photos and logo.
- **Containers without root**, without kernel capabilities and with exact versions of every image.

## Consequences

- Image versions do not update themselves: they have to be raised by hand in `Dockerfile`, `infra/*.yml` and `package.json` (`backup:test`).
- The quote link is stored as it is and not just its hash, because the workshop needs to copy it again. Whoever can read the database can already read the quote.
- The backup service still starts as root inside its container: it needs to in order to start the PostgreSQL with which it checks each backup.
- The image carries development dependencies (the Prisma CLI and `tsx`), which it uses to migrate and for the demo.
- None of this replaces HTTPS: opening it outside the machine needs a proxy with a certificate in front.
