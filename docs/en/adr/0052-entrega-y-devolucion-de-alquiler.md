# ADR 0052: Rental handover and return

[Castellano](../../adr/0052-entrega-y-devolucion-de-alquiler.md) · **English**

Date: 2026-12-25. Status: accepted.

## Context

On closing a contract, the machine became available without anyone having looked at it, and there was no record of how it went out or came back, which is what gets argued about when there is a dent.

## Decision

- `FleetHandover`: one handover and one return per contract, with the hours, a fixed list of points (fine or damaged, with a note), photos (`Attachment.handoverId`) and the customer's signature. A sale only has a handover.
- The points are JSON validated by the schema in `packages/shared`: they are always read and written together. What a machine does not have is left unmarked.
- New damage is calculated by comparing the two sheets (`newDamages`); it is not stored.
- Once signed, neither the sheet (trigger) nor its photos change.
- On closing the contract the machine becomes **to be checked** (`REVIEW`) and no other contract can be activated until someone marks it as available or repairs it. Without hours on closing, those of the return apply.
- The sheet is not required for activating or closing: some handovers do not pass through the workshop.

## Consequences

- Damage is charged with an invoice by hand or with the job sheet of the repair (ADR 0051).
- Cancelling an active contract still leaves the machine available: it is undoing a mistake, not a return.
- Mechanics do not see contracts, so the sheet is filled in by the front desk, the office or the workshop manager.
