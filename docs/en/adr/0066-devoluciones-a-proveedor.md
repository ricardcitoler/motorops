# ADR 0066: Returns to the supplier

[Castellano](../../adr/0066-devoluciones-a-proveedor.md) · **English**

Status: accepted (block 2 of the December improvements, 25/12/2026).

## Decision

- A return is another `DeliveryNote` (`returnOfId`, `DV-` code, same numbering) with negative `SUPPLIER_RETURN` movements. That way the
  list, the export, "not invoiced" and adding it to the supplier's invoice work with nothing of their own: there it subtracts.
- It is made from the incoming delivery note: each movement points to the entry it returns (`referenceId`), leaves at its purchase cost
  and never adds up to more than arrived. A `CHECK` requires a delivery note, an entry and a negative quantity.
- The average cost is recalculated by removing what is returned at the cost it came in at. If some of those units had already left at the
  average cost and the result were negative, the average cost does not change.
- Only what is available is returned: what is reserved for a work order must be released first.
- Purchases in analytics subtract what was returned on the date of the return.

## Consequences

The return does not reopen the order: the replacement part comes in with a new delivery note. What was received before delivery notes
existed (ADR 0014) is taken out with an adjustment. The document is not sent by email; it is downloaded. A standalone credit note is
still not recorded on its own.
