# ADR 0061: Sending the order to the supplier by email

[Castellano](../../adr/0061-pedido-al-proveedor-por-email.md) · **English**

Status: accepted (block 2 of the December improvements, 25/12/2026).

## Context

"Send" only changed the status of the order: it had to be sent separately, by hand.

## Decision

- **`POST /purchase-orders/:id/email`** (`purchases.manage` permission) generates the PDF, stores it in `PurchaseOrder.pdf`, leaves a
  `MessageDelivery` of type `PURCHASE_ORDER` and, if the order was a draft, marks it as sent. All in one transaction and with the
  order locked, so the PDF carries the lines it was sent with. The worker sends it, like the other notices.
- **It is not a customer notice**: it has no rule, template or consent. Whoever sends it writes the destination and the text.
- **"Mark as sent without email" is still there**, for what is ordered by phone or on the supplier's website.
- **It can be sent again** while there are goods left to receive. The idempotency key prevents a double press from sending two. If the
  order is cancelled before the email goes out, the worker does not send it.
- **The PDF carries neither the notes nor the work orders**, which belong to the workshop. It carries the manufacturer's reference or,
  failing that, the SKU.

## Consequences

Cancelling an order already sent does not notify the supplier: they have to be told. `PurchaseOrder.pdf` is omitted (`omit`) from every
query that does not need it.
