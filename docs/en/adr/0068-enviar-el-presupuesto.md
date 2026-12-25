# ADR 0068: Sending the quote and marking it by hand are two actions

[Castellano](../../adr/0068-enviar-el-presupuesto.md) · **English**

Status: accepted (requested by Ricard, 25/12/2026).

## Context

"Mark as sent to the customer" also sent them the notice with the link. The name did not say so and, if the notice could not go out (no
email, no consent or the rule turned off), nobody found out on the quote's screen.

## Decision

- **`POST /quotes/:id/send` sends** and `POST /quotes/:id/mark-sent` only marks it. Both set the validity, close the lines and create the
  customer's link.
- **It is still the `QUOTE_SENT` notice** (ADR 0009), with its rule, its template and the customer's consent. `recipient` in the
  `QuoteDto` says where it would go or why it would not go out, with the same function the worker uses (`decideDelivery`). The web app
  only offers to send when it can go out.
- **`send` on a quote already sent sends it again**, if it is the latest version and still valid. With one in the queue it gives a 409.
  The validity does not change and delayed notices (`OFFSET`) are not repeated.
- **The result can be seen on the quote** (`deliveries`). A sent quote without any was marked by hand.

## Consequences

Turning off the "Quote sent" notice also removes the send button; the screen explains it and links to the notices.
