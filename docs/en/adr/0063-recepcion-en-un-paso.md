# ADR 0063: Reception in a single step

[Castellano](../../adr/0063-recepcion-en-un-paso.md) · **English**

Status: accepted (block 2 of the December improvements, 25/12/2026).

## Context

Receiving a car that had never come before took three new records on three screens: customer, vehicle and work order.

## Decision

- **`POST /work-orders/reception`** receives one of the workshop's vehicles (`vehicleId`) or a new one (`vehicle`) and, if it has no
  owner yet, a chosen or new customer. It all goes in one transaction that ends in `WorkOrdersService.open`, the usual creation.
- **The web app looks up the plate** (`ReceptionForm`) with the lists that already exist. If someone else registers the same one
  meanwhile, the unique constraint prevents it and the usual 409 appears.
- **It does not change the owner** of a vehicle that already has one: it answers 409. That is corrected on the vehicle's page.
- **Permissions**: `workOrders.create` for the route; registering or linking a vehicle also asks for `vehicles.manage`, and a new
  customer, for `customers.manage`.
- "New work order" remains for those who cannot register vehicles and for searching by customer.

## Consequences

Reception also accepts a new field in `createWorkOrderSchema`, but it has to be added to `ReceptionForm` by hand. Two machines from
different makes may share a serial number: the form proposes the first, and the other is received from its own page.
