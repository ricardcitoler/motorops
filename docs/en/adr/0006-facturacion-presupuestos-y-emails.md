# 0006 · Quotes, invoices, payments and emails

[Castellano](../../adr/0006-facturacion-presupuestos-y-emails.md) · **English**

Status: accepted (phase 5). The emails are extended and replaced by [0009](0009-avisos-a-clientes-plantillas-y-canales.md): `EmailDelivery` becomes `MessageDelivery`, with templates, rules and consent.

## Decisions

- **Exact arithmetic.** Amounts travel as decimal text and are calculated with `BigInt` in `packages/shared` (`lineNet`, `documentTotals`). The net amount of a line is rounded to cents (half away from zero); VAT is calculated per rate on the sum of the bases. The API and the web app use the same functions.
- **Versioned quotes.** Each quote is a version of the work order (`version` unique per work order). Stored states: draft, sent, accepted, rejected; "expired" is calculated from `validUntil`. Accepting requires a quote that has been sent and is still valid, stores who accepts, how and who records it (CHECK in the database), rejects the other open versions and approves the work order if it was pending.
- **Invoices.** One per work order (partial index) and, at most, one corrective invoice per invoice. They are created from the last accepted quote or, if there is none, from the work order. The number is assigned on issuing, in the same transaction, with an `INSERT … ON CONFLICT DO UPDATE … RETURNING` on `InvoiceSeries` (a series per workshop and year: `F2026`, `R2026`): no gaps or duplicates even when issuing at the same time.
- **Immutability.** Issuing stores snapshots of issuer, recipient, lines, totals and the PDF. A trigger prevents an issued invoice and its lines from being modified or deleted; only the test cleanup skips it with `motorops.allow_purge`. To correct it, a corrective invoice is created with negative lines.
- **Payments.** The payment status (pending, partial, paid) is calculated from the payments. Each payment locks the invoice (`FOR UPDATE`), cannot exceed the balance and carries an `idempotencyKey`.
- **Emails (outbox).** Issuing with sending creates an `EmailDelivery` in the same transaction, with a unique `dedupeKey` (event + recipient). The worker queues it in BullMQ every 2 s (jobId per attempt), claims the row (`SENDING`, `attempts + 1`), sends it by SMTP and stores the provider's id. It retries with exponential backoff up to 5 attempts; after that it stays `FAILED` with the error in view and can be retried by hand.

## Residual risk

SMTP is not idempotent: if the worker goes down after the server accepts the email and before it is marked `SENT`, the retry will send it again. This is accepted (a duplicate invoice email changes no data); the invoice is never duplicated.

## Pending

- A screen for the workshop's tax settings (today they are set in the database or in the seed).
- Sending the quote by email and acceptance through a link by the customer.
- The PDF does not intend to meet any regulatory requirement (Verifactu, TicketBAI…).
