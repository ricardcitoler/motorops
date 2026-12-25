# ADR 0030: Overdue invoice notices

[Castellano](../../adr/0030-avisos-de-facturas-vencidas.md) · **English**

Status: proposed (pending review by Ricard)

## Context

The workshop had to look by hand at which invoices were overdue and chase them one by one.

## Decision

- Type `INVOICE_OVERDUE` (billing category, email only) with an `AFTER` trigger: however many days after the due date the
  workshop chooses. It accepts several rules, to insist at several points.
- The starting rule, at 3 days, is born **disabled**: chasing a payment is the workshop's decision.
- `apps/worker/src/reminders.ts` plans them, like the other reminders. It only looks at the last 7 days of each term, so that
  turning it on does not suddenly chase old invoices.
- On sending it checks again that the invoice is still issued, not corrected and with an amount outstanding, and recalculates
  that amount: a partial payment changes what is claimed and a full one cancels the notice. It attaches the invoice's PDF.

## Limits

- It is a reminder, not a demand for payment with legal effects. It calculates neither interest nor surcharges.
