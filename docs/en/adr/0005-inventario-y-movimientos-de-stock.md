# ADR 0005: Inventory, stock movements and reservations

[Castellano](../../adr/0005-inventario-y-movimientos-de-stock.md) · **English**

Status: accepted (phase 4, December 2026).

## Movements as the source of truth

- `StockMovement` is a history that only grows. Each movement carries a signed `onHandDelta` and `reservedDelta`. A PostgreSQL trigger rejects any `UPDATE`, and mistakes are compensated with new movements (an adjustment or a return).
- `StockBalance` (on hand, reserved, average cost and version) is the running total of each product's movements. It only changes with an atomic `UPDATE ... SET onHand = onHand + Δ`, in the same transaction that creates the movement. Adding up the deltas rebuilds the balance, and an e2e test checks it.
- Available = on hand − reserved. A `CHECK` (`onHand >= 0`, `reserved >= 0`, `reserved <= onHand`) keeps it from being negative. If the database rejects it, the API answers 409 "Not enough stock available".
- The `UPDATE` of the balance locks the product's row until the end of the transaction. That serializes concurrent operations on the same product without explicit locks. Tested example: five simultaneous reservations of 6 units out of 24 available give four 201s and one 409.

| Movement | On hand | Reserved | Unit cost |
| --- | --- | --- | --- |
| Entry | + | | purchase cost; recalculates the weighted average cost |
| Adjustment (reason required, `inventory.adjust`) | ± | | average cost at that moment |
| Reservation / release | | ± | |
| Consumption (fitting) | − | − | average cost at that moment, stored in the movement |
| Return (referring to the consumption) | + | | that of the original consumption |

## Work order rules

- **Reservations:** parts can be reserved in any open state of the work order.
- **Fitting:** only with the work order approved or in progress. Fitting consumes the whole reservation; if material is left over, it is returned. Taking the reservation from `ACTIVE` to its final state is a conditional `updateMany`, so a double click gives one 201 and one 409.
- **Returns:** they never exceed what was consumed minus what was already returned. The calculation is made after locking the balance, so two simultaneous returns do not exceed it either.
- **Closing the work order:**
  - With active reservations it neither moves to quality check nor is completed (409).
  - Cancelling it releases its reservations in the same transaction as the change of state.
- **Cost of materials of the work order:** sum of (consumed − returned) × cost of the consumption. It does not use the current catalogue price. Only roles with `inventory.viewCost` see it.

## Idempotency

Each movement started by the user carries an `idempotencyKey`, unique per workshop (unique index).

- The web app generates it when a form is opened or a button is pressed, and repeats it if the same action is sent again.
- If the key already exists, the API does not repeat the movement and returns the current state.
- If two simultaneous requests arrive with the same key, one inserts and the other hits the index; the second is treated as a repetition.
- Reusing a key for another operation answers 422.

`@nestjs/idempotency`, which stores HTTP responses in a separate store, was ruled out. Here the key lives in the movement itself and is checked in the same transaction, which is what the spec asks for ("does not duplicate movements even if the request is repeated").

## Weighted average cost

`avg' = (on hand × avg + q × cost) / (on hand + q)` on each entry and return, calculated in the same `UPDATE`. The valuation method must be validated before production, as the spec says.

## Pending

- Supplier purchases (orders and delivery notes). Today the entry is recorded by hand, with a note.
- Product picker with search in the work order. Today it is a select with the first 100 active products.
- Fitting part of a reservation. Today it is fitted whole and what is left over is returned.
- Profitability per work order: it comes with billing (phase 5), which provides the income.
