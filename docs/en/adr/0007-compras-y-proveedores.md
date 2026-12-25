# ADR 0007: Suppliers and purchase orders

[Castellano](../../adr/0007-compras-y-proveedores.md) · **English**

Status: accepted (December 2026).

## Life cycle of the order

Draft → Sent → Partly received → Received. It can be cancelled as a draft or once sent; as soon as goods arrive it no longer can, because what has been received is stock and is not undone by cancelling (it is corrected with an adjustment or a return, like the rest of the inventory).

- Lines are only added or removed in a draft. "Add what is below minimum" puts in the parts with available ≤ minimum that are bought from that supplier (`Product.supplier` text equal to the name, regardless of case) or have no supplier, with a quantity up to twice the minimum and the current average cost as the proposed cost.
- "Sent" only marks the order. No email goes to the supplier: the email outbox exists and can be used later.
- The number `PC-00001` is sequential per workshop (`Organization.purchaseOrderSeq`, incremented in the transaction that creates the order). Unlike with invoices, a gap does not matter.

## Receiving

- Each receipt carries an `idempotencyKey` and a quantity per line. In a single transaction it locks the order (`UPDATE ... WHERE status IN ('SENT','PARTIAL')`), adds what was received on each line, creates one stock entry per line at the cost of the order (recalculating the average cost, like any entry) and recalculates the status.
- `StockMovement.purchaseOrderLineId` links the entry to its line. The idempotency key goes on the first movement: a retry with the same key returns the current state without duplicating stock. The web app generates a new key for each delivery.
- A `CHECK` (`received <= quantity`) prevents receiving more than was ordered; the API turns it into a 409.

## Permissions

`purchases.view` (administration, workshop manager and accounting) and `purchases.manage` (administration and workshop manager). Receiving goods is `purchases.manage`, not `inventory.manage`, even though it moves stock.

## Out of scope for now

Returns to the supplier and several rates per supplier and part. Delivery notes, supplier invoices and orders for a work order are in ADR 0014.
