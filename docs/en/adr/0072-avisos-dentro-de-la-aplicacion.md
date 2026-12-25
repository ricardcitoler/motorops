# ADR 0072: Notifications inside the application

[Castellano](../../adr/0072-avisos-dentro-de-la-aplicacion.md) · **English**

Status: proposed (pending review by Ricard)

## Context

If a customer accepted their quote from the link, nobody found out until they opened the work order. The same went for appointments
requested online, parts arriving or a job just assigned.

## Decision

- `StaffNotice`: one row per recipient, created with `notifyStaff(tx, …)` in the transaction of whatever happened. It is not the queue of
  customer notices (`MessageDelivery`): it does not leave the workshop or ask for consent.
- Who receives what:

| Notification | Received by |
| --- | --- |
| The customer accepts or rejects from their link | whoever manages quotes |
| Appointment requested online | whoever manages appointments |
| Work assigned | that person |
| Work approved | those assigned |
| Parts arrive for a work order | those assigned and whoever manages work orders |
| On hold or in quality check | whoever manages work orders |
| Finished | whoever hands over |
| Days off requested, approved or not (ADR 0073) | whoever organizes the shifts; whoever requested them |
| Not clocked out | that person and, two hours later, whoever corrects time |

- Whoever does it does not notify themselves. The row stores the plate and the name; the web app writes the sentence in each person's
  language.
- The bell asks every minute while the tab is in view and on returning to it; anything new also appears in the corner.
- They are kept for 60 days.
- Each type can be turned off for the whole workshop in Communications › To the team, apart from what goes to customers
  (`StaffNoticeMute`: one row per type turned off). `notifyStaff` and the worker look at it before creating anything.
  `notifications.manage` permission.
- Not clocked out (`apps/worker/src/clock-outs.ts`): one hour after the shift or, without a shift, ten from clocking in
  (`CLOCK_OUT_GRACE`). Once per attendance, with `dedupeKey`. It does not close the attendance: a person knows when they left.

## Limits

- There are no phone notifications with the application closed: whoever left without clocking out sees it on opening it again. Nor can they
  be turned off person by person.
- Up to a minute's delay: one open connection per person is not worth it for this.
