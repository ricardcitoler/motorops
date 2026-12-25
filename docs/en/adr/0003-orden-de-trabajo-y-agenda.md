# ADR 0003: Work order, approval and basic calendar

[Castellano](../../adr/0003-orden-de-trabajo-y-agenda.md) · **English**

Status: accepted (phase 2, December 2026).

## State machine

The `WORK_ORDER_TRANSITIONS` table in `packages/shared` is the only source: the API enforces it and the web app only uses it to draw buttons. Each transition declares its source states, its destination, the roles that can make it and whether it requires a reason.

| Transition | Roles | Reason |
| --- | --- | --- |
| Draft → Diagnosis | Admin, Front desk, Manager | |
| Diagnosis → Pending approval | Admin, Manager | (needs at least one task) |
| Approved / In progress / On hold → Pending approval | Admin, Manager | Yes (change of scope) |
| Pending approval → Approved | Admin, Front desk, Manager | Optional note |
| Approved → In progress | Admin, Manager | |
| In progress ↔ On hold | Admin, Manager, assigned Mechanic | Reason for the hold required |
| In progress → Quality check | Admin, Manager | (all tasks finished) |
| Quality check → In progress (reopen) | Admin, Manager | Yes |
| Quality check → Completed | Admin, Manager | (all tasks finished) |
| Completed → Delivered | Admin, Front desk | |
| Any except Delivered/Cancelled → Cancelled | Admin, Manager | Yes |

- Each transition inserts a row in `WorkOrderTransition` (actor, instant, previous and new state, reason). That history is not edited.
- The change of state is an `UPDATE ... WHERE status = <state read>`: if another user changed it first, it answers 409 instead of overwriting it.
- `closedAt` only exists in Delivered/Cancelled and `holdReason` only in On hold: CHECKs in the database guarantee it.

## Approval per task

Approval is recorded per task (`WorkTask.approvedAt`). Recording the approval of the work order seals every pending billable task.

- A **billable** task is only worked on with the work order In progress and the task approved.
- A **non-billable** task (diagnosis) can already be worked on in Diagnosis.
- Adding a billable task after approval, or changing its description or whether it is charged, leaves it unapproved: a new approval must be requested. What was done until then is kept.

The versioned quote (which version the customer accepted) arrives in phase 5 and will hang from this same transition.

## Mechanic

Mechanics only see the work orders in which they have an assignment (`Assignment`, to the work order or to a task) through their employee record linked to their user. For them, someone else's work order answers 404. They can only change the status of tasks and set or remove the hold.

## Numbering

`Organization.workOrderSeq` is incremented in the same transaction that creates the work order. The `UPDATE` locks the workshop's row, so two simultaneous creations get different numbers. There is also a unique index `(organizationId, number)`. The number is shown as `OT-00001`.

## Basic calendar

- An appointment stores the vehicle and its owner at that moment.
- Two **scheduled** appointments of the same vehicle do not overlap: exclusion constraint `EXCLUDE USING gist` (`btree_gist` extension) on `tsrange(startAt, endAt)`. The violation (23P01) answers 409.
- Receiving an appointment opens the work order and marks the appointment as received in the same transaction.
- Instants are stored in UTC. The web app converts the workshop's local time (`Organization.timezone`) with `zonedToUtc` from `packages/shared`, which respects clock changes.

## Pending for later phases

- Phase 3: open work sessions will prevent the work order from being completed and will be paused when it is put on hold (marked with `ponytail:` in the service).
- Cancelling with reserved stock or an issued invoice (phases 4 and 5).
- Calendar per lift or per employee and weekly view (evolution).
