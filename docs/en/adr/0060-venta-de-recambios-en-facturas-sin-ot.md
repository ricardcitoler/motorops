# ADR 0060: Selling parts on invoices without a work order

[Castellano](../../adr/0060-venta-de-recambios-en-facturas-sin-ot.md) · **English**

Status: accepted (block 2 of the December improvements, 25/12/2026).

## Context

On an invoice made by hand, a part was free text: it was sold and stayed in the warehouse.

## Decision

- **The part is chosen from the warehouse** (`POST /invoices/:id/parts`) and the line stores its `productId`. A line written by hand
  moves no stock: it is for special orders or services.
- **It is deducted on issuing**, in the same transaction that assigns the number: one `CONSUME` per product with `invoiceId`. The
  draft reserves nothing. If there is not enough available, a 409 with the missing part and without using up a number.
- **Only invoices without a work order.** On a work order the part already left when it was fitted, so its invoice neither moves the
  warehouse nor accepts parts this way. The condition is `Invoice.workOrderId`, not the origin of each line.
- **Correcting does not return by default.** A credit may just be a wrong price. On correcting, it asks, and
  `DocumentLine.returnsToStock` stores it per line; issuing it creates a `RETURN` that points to the original consumption, at its
  cost and never above what was sold. There is at most one corrective invoice per invoice, so that is the only limit needed.
- **Not retroactive.** Invoices already issued have no `productId` on handwritten lines; stock is not recalculated.

## Consequences

Sales count towards "Parts used" in analytics, which reads `CONSUME` and `RETURN`. When deleting test data, stock movements go before
invoices.
