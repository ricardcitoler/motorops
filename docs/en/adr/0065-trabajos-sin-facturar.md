# ADR 0065: Finished work not yet invoiced

[Castellano](../../adr/0065-trabajos-sin-facturar.md) · **English**

Status: accepted (block 2 of the December improvements, 25/12/2026).

## Decision

- The list is calculated, not stored: a completed or delivered work order without an ordinary invoice, not even a draft
  (`GET /invoices/uninvoiced`).
- The amount is the one the invoice would have: the last accepted quote or, if there is none, `linesFromWorkOrder`.
- A warranty job or a touch-up would stay there forever, so a work order can be marked as not charged (`WorkOrder.noChargeReason`,
  reason required, `invoices.manage`, audited). Preparing an invoice for it clears the mark.

## Consequences

A work order whose invoice was corrected in full does not return to the list: only one ordinary invoice fits per work order. Jobs on
fleet machines do not appear, because the workshop pays for most of them; they are charged from their own job sheet (ADR 0051).
