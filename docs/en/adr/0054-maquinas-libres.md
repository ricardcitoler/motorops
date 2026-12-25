# 0054. Available machines and overdue rentals

[Castellano](../../adr/0054-maquinas-libres.md) · **English**

Date: 2026-12-25 · Status: accepted

## Context

Whoever picks up the phone needs to know which forklift they can offer and for when, and nothing warned of a rental whose return date had passed: it stayed active without the home page saying so.

## Decision

- `GET /fleet/availability` calculates the gaps from draft and active contracts, the same ones PostgreSQL does not allow to overlap. Nothing is stored. `freeWindow` and `isBooked` (shared) are the two rules.
- A machine that should have come back and has not does not count as available on any day: offering it would be promising something you do not have.
- With dates, only those available on all those days are shown. Without them, all of them, with the next six weeks.
- Anyone who can see the fleet sees the days; the customer and the contract, only with `fleet.viewContracts`.
- Overdue rentals appear at the top of Fleet and on the home page.

## Consequences

- A machine "to be checked" or under maintenance appears with that mark, but there is no knowing when it will be ready: repairs have no end date.
- The whole fleet is sent without pagination.
