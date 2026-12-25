# Inventory

The inventory keeps parts with physical stock and reserved stock separately. Available is physical minus reserved, and the database does not let it go negative.

![Inventory list with low stock marked](/wiki/inventario.png)

## Movements are the source of truth

Every change in stock creates a `StockMovement`, which cannot be changed or deleted afterwards (a database trigger prevents it). The balance (`StockBalance`) is the sum of those movements, and an automatic check verifies that it adds up.

| Movement | Physical | Reserved | Cost |
| --- | --- | --- | --- |
| Stock in (purchase) | goes up | | recalculates the weighted average cost |
| Adjustment (with a reason) | up or down | | the average cost at the time |
| Reservation / release | | up or down | |
| Use (fitted in a work order) | goes down | goes down | the average cost at the time, stored in the movement |
| Use (sold on an invoice without a work order) | goes down | | the average cost at the time |
| Return | goes up | | the same cost as the use it returns |

## In the work order

- A part can be reserved while the work order is open.
- Fitting it (using the reservation) requires the order to be approved or in progress; anything left over is returned.
- Returns never exceed what was used minus what has already been returned.

## Reading the barcode with the camera

The **Scan** button opens the camera of the phone, tablet or laptop:

- In the part’s record, it stores its **barcode**. This comes first: only a part that already has one is recognised.
- When choosing a part (in a work order, a purchase order or a delivery note), it picks it without typing.
- When receiving a purchase order, it counts what arrives (see [Purchasing](./compras)).

If the camera cannot be used, **Take a photo** reads the code from a photo. The browser only allows the camera at an address starting with `https`; whoever manages the installation has the steps in the deployment page.

## What prevents a mistake here

A repeated request (for example, a double click when reserving) does not duplicate the movement: it carries an idempotency key. And a reservation that would leave available stock negative is rejected with a clear error, not silently accepted.

See also [Purchasing](./compras), which is how new goods reach the inventory.
