# ADR 0013: Settings, passwords, files and export

[Castellano](../../adr/0013-ajustes-contrasenas-archivos-y-exportacion.md) · **English**

Status: proposed (pending review by Ricard)

## Decision

- **Settings** (`/organization`, `settings.manage` permission): they edit the `Organization` row. No versioning is needed:
  the invoice already copies the issuer's data when issued, and each line stores its price and VAT. `AuditEvent` records
  what changes.
- **Password recovery**: the API only creates the request (`PasswordReset`) and always answers 204. The worker generates
  the token when sending the email and only its SHA-256 stays in the database, so it never appears in clear in any table.
  It travels in the link's fragment (`/restablecer#…`), which the browser does not send to the server. It expires in one
  hour and is marked as used with an atomic `UPDATE`. Changing a password, by any of the three routes, deletes the user's
  other sessions.
- **Photos and files** (`Attachment`): they hang from a work order or a vehicle (`CHECK`), with a composite key per
  workshop. The type is deduced from the first bytes (JPG, PNG, WebP or PDF), never from what the browser says. The browser
  shrinks photos to 2,000 px, which also strips their metadata, location included. Limit of 10 MB per file and 100 per work
  order or vehicle.
- The content is stored **in PostgreSQL** (`bytea`), not on disk or in a separate store: a single backup, no orphaned files
  and no volume shared between containers.
- **Time by hand**: creating a forgotten attendance or session uses the permission and the audit action of corrections
  (`time.correct`), with `before` set to null. The exclusion constraints still prevent overlaps.
- **Export** (`/exportar/<list>` in the web app): it walks the same API query that draws the table, so it inherits filters,
  permissions and isolation. CSV with `;`, decimal comma and BOM, to open it with Excel in Spanish. Texts that Excel would
  run as a formula get an apostrophe in front.

## Consequences

- With many photos, the database and its backups grow: at about 400 KB per photo, 1,000 work orders with five photos are
  about 2 GB. If they outweigh the rest, it will be time to move the content to an object store without changing the API.
- PDFs are stored exactly as they arrive, with no antivirus.
- The CSV is cut at 10,000 rows (1,000 attendance records) and says so on the last line.
