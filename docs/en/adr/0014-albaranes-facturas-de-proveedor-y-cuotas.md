# ADR 0014: Delivery notes and supplier invoices, orders for the work order and machinery instalments

[Castellano](../../adr/0014-albaranes-facturas-de-proveedor-y-cuotas.md) · **English**

Status: proposed (pending review by Ricard)

## Context

Purchases ended when the order was received: there was no trace of the delivery note, of which supplier invoice charged for
it, or of what was left to pay. Nor was a part ordered for a work order linked to it. And machinery contracts had an amount
and a period, but nobody proposed invoicing their instalments.

## Decision

### Orders for a work order

- `PurchaseOrderLine.workOrderId` says which work order the line is for. From the work order, "Order part" adds it to the
  last draft order of the part's usual supplier, or opens one. The same part can go to the warehouse and to each work
  order, one line per destination (unique index with `NULLS NOT DISTINCT`).
- On receipt it is **reserved for the work order** in the same transaction. If the work order is already closed, it stays
  free in the warehouse.
- The status of the work order does not change by itself: whoever runs it decides when to put it on hold and when to resume.

### Delivery notes (`DeliveryNote`, `AC-00001`)

- **Their lines are the stock entries** (`StockMovement.deliveryNoteId`): there is no second table that could fall out of
  step. That is why they are neither edited nor deleted; a wrong quantity is corrected with a stock adjustment.
- Each receipt of an order creates its own. If the supplier puts several orders on one delivery note, receipts with the
  same number are added to the same one, unless it has already been invoiced. Goods without an order are recorded by hand.
- The supplier's number is not repeated within that supplier.

### Supplier invoices and payments

- `SupplierInvoice`: draft → recorded. As a draft it takes delivery notes (one line for each, at the amount received) and
  other items, also negative ones. A delivery note is on a single invoice.
- The base, the VAT and the tax amount are adjusted to whatever the paper says; if the base does not match what was
  received, the page points it out.
- Once recorded it no longer changes and counts as pending payment. It is due according to the supplier's terms (30 days if
  it has none). It can go back to draft while it has no payments.
- Payments are partial and idempotent, with the invoice locked, and a `CHECK` prevents paying more than the total. They are
  **only noted down**: the application moves no money.
- New permission `payables.manage` (office and administrator). The workshop manager sees them but does not manage them.

### Contract instalments

- They are not stored: `dueInstallments` (shared) calculates them from the contract's dates and what has been invoiced, and
  they add up to the expected total. Month and week, in advance; rental by the day, at the end of each month or of the
  contract; sale, once.
- Invoicing an instalment creates a **draft** invoice linked to the contract and the period, which is reviewed and issued
  like the rest. A unique index prevents invoicing the same period twice. Deleting the draft makes it pending again.
- If the contract has a finance company, it collects the instalments and they are not proposed.
- `billingFrom` marks from when it is invoiced here. Contracts already under way when this version was installed start that
  day, so as not to propose instalments that may have been collected elsewhere.

## Consequences

- Receipts from before this version have no delivery note: they do not appear as pending invoicing.
- Left out: returns to the supplier, withholdings and the equivalence surcharge, a standalone credit note (it goes as a
  negative line on the next invoice), bank remittances, and issuing instalments without anyone reviewing them. The deposit
  and the purchase option are not invoiced either: they are added by hand.
- The list of pending instalments walks the active and closed contracts on every query: enough for hundreds.
