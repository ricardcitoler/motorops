# ADR 0050: Customers' machines

[Castellano](../../adr/0050-maquinas-de-clientes.md) · **English**

Date: 2026-12-25. Status: accepted.

## Context

The number plate was required and the VIN demanded 17 characters, so a customer's forklift could be neither registered nor repaired. The fleet (`Machine`, ADR 0010) only holds the workshop's own machines.

## Decision

- **A customer's machine is a `Vehicle` with `kind = MACHINE`**, not a separate table. That way it has appointments, work orders, quotes, inspection, signatures, photos and invoices from day one.
- **The plate is optional.** A `CHECK` requires a plate or a `vin`, which holds a vehicle's VIN (17 characters) or a machine's serial number (free). The serial number is unique per make, because two manufacturers may repeat a short one.
- **`odometer` is hours of use on a machine** and kilometres on a vehicle. The screen and the PDFs change the label; there is no second column.
- When part of it is edited, the API checks the whole record again (`vehicleIssue`).
- DTOs carry `plate` and `serial` (the latter only when there is no plate). The public link of the quote does not show the VIN of a vehicle with a plate.

## Consequences

- Online booking still asks for a plate.
- Selling a fleet machine does not yet turn it into the customer's machine: it is registered by hand.
