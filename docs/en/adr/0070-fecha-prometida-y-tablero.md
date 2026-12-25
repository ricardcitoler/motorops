# ADR 0070: Promised date, mechanic and work order board

[Castellano](../../adr/0070-fecha-prometida-y-tablero.md) · **English**

Status: proposed (pending review by Ricard)

## Context

The work order list did not say when each vehicle had been promised for, who was handling it or why it was stopped.

## Decision

- `WorkOrder.promisedAt` is optional: what the customer has been told. A work order is **late** if that time has passed and it is not
  completed, delivered or cancelled. The API calculates it (`late`); it is not stored.
- The work order summary also carries the reason for the hold, who is assigned and who has the clock running. The latter only for those
  who can see other people's time (`time.viewAll`).
- The board groups the open ones by status, nearest date first. Cards are not dragged: each change of status has its rules (reason,
  finished tasks, approval) and is made on the work order's page.
- A completed work order stays among the open ones for 7 days (`FINISHED_SHOWN_DAYS`). After that, if nobody has handed it over, it leaves
  the board, the list and today's deliveries, and in its place it says how many there are, with a link to see them
  (`/ordenes?estado=sin-entregar`): hiding them altogether would be forgetting a vehicle that is still in the workshop. Searching finds
  everything.

## Limits

- The board shows up to 100 open work orders and says if there are more.
- The promised date is not proposed automatically from the workshop's workload, nor is the customer notified if it changes.
