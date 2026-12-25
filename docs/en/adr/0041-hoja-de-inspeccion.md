# ADR 0041: Inspection sheet

[Castellano](../../adr/0041-hoja-de-inspeccion.md) · **English**

Date: 2026-12-25. Status: accepted.

## Context

Customers approve more readily what they can see. The workshop already had the public link of the quote (ADR 0015) and the work order's photos (ADR 0013), but no way of saying what condition the vehicle is in.

## Decision

- **One sheet per work order** (`Inspection`), with 16 built-in points by zone (`INSPECTION_ZONES` in shared, with their names in the messages) and any added by hand. A `CHECK` requires each point to be either built in or written, never both.
- **Result in three colours**: good, soon or urgent, with a note and photos. Empty means "not checked" and is not shown to the customer.
- **Each tap saves itself**, in a queue, so that the tablet neither loses anything nor mixes up two taps in a row.
- **The customer sees it in the link of their quote only when it is finished.** Reopening it withdraws it, and that is recorded in the audit log.
- **If they accept a quote with the sheet finished, it can no longer be changed**: it is what they saw when deciding.
- The photos are `Attachment` with `inspectionItemId`. The public link only serves those of checked points of a finished sheet; the work order's other photos remain internal. With the sheet finished, none are added or deleted.
- It is filled in by whoever has `workOrders.work` (mechanics, only on their work orders), and photos ask for `attachments.manage`.

## Consequences

- The customer accepts or rejects the whole quote, not point by point. Approving in parts requires deciding first how what is left out gets invoiced.
- The list of points is the same for every workshop.
