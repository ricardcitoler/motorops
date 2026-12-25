# ADR 0004: Shifts, attendance and work sessions

[Castellano](../../adr/0004-tiempos-fichajes-y-sesiones.md) · **English**

Status: accepted (phase 3, December 2026).

## Attendance versus booked time

- **Shift** (`Shift`): expected hours with a planned break. It is planning, so it can be deleted.
- **Attendance** (`Attendance` + `AttendanceBreak`): the employee's clock-in, clock-out and breaks. It is presence.
- **Work session** (`WorkSession`): actual time on a work order, with an optional task. It is booked time.
- **Assignment**: says who can work on a work order. It records no time.

On the Time screen, net presence is attendance minus breaks, and booked time is the sum of sessions. Both are clipped to the workshop's day. With the example in the spec (8 h of presence and 7 h 30 min booked) it gives 93.75%, and that is how the seed leaves the previous day.

## Rules

- Each user clocks in and works as their own employee record (`Employee.membershipId`). Without an active record they cannot clock in (409).
- To open a session you must have clocked in, not be on a break, be assigned to the work order (otherwise 404), and the task must be workable according to `canWorkTask` in `packages/shared`. It is the same rule as for changing the status of tasks: a billable task needs approval.
- Pausing closes the session and resuming opens another. "Finish task" closes the session and marks the task as finished.
- Clocking out or starting a break with an active session answers 409 `ACTIVE_SESSION`. The web app asks and repeats with `confirm: true`, which closes the session at the same instant.
- Work order states:
  - Putting it on hold or requesting a new approval closes the open sessions (reason `WORK_ORDER_ON_HOLD` / `APPROVAL_REQUIRED`).
  - Moving to quality check, completing or cancelling with open sessions answers 409.
- `costRateSnapshot` stores the employee's cost per hour when they start. It only leaves the API for roles with `employees.viewCost`.

## Integrity in PostgreSQL

- One active session per employee: partial unique index `WHERE "endedAt" IS NULL`. With two simultaneous "starts" one wins and the other gets a 409 (P2002), and there is a test for it.
- No overlaps in the history: `EXCLUDE USING gist` on `tsrange(startedAt, COALESCE(endedAt, 'infinity'))` for sessions and attendance, and on `tsrange(startAt, endAt)` for shifts. A correction that would run into another session answers 409.
- One open attendance per employee and one open break per attendance: partial indexes.
- A duration of 0 is allowed (`endedAt >= startedAt`): starting and stopping in the same millisecond is not an error.

## Audited corrections

`PATCH /work-sessions/:id` and `PATCH /attendance/:id` require `time.correct` (Admin and Workshop manager; not Front desk or Mechanic) and a reason. Each correction writes an `AuditEvent` with the previous and new values, the author and the reason. Correcting the end of a forgotten session closes it with reason `CORRECTION`, and the corrected attendance is left as `MANUAL`.

## Time zone

Instants are stored in UTC and durations are real differences between instants, so a session that crosses midnight or a clock change keeps its duration. Days are cut in the workshop's zone with `zonedToUtc`, and `overlapMs` splits a session between days. There are unit tests for the 25 h day and the 23 h day.

## Pending

- Creating by hand a session or attendance that was forgotten altogether. Today only existing ones can be corrected.
- Evidence or photos and progress notes from My day (they need file storage).
- Productivity reports per period (phase 6, dashboard).
