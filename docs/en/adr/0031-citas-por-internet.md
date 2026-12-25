# ADR 0031: Online booking

[Castellano](../../adr/0031-citas-por-internet.md) · **English**

Status: proposed (pending review by Ricard)

## Context

Customers could only ask for an appointment by phone or at the counter. The calendar already knows which lifts are taken
(ADR 0015).

## Decision

- Public page `/cita/<workshop address>`, off until an administrator turns it on in Settings (`BookingSettings`: hours,
  duration, notice and how many days ahead).
- What the customer sends is a `BookingRequest`, not an appointment: it creates neither customers nor vehicles until someone
  with `appointments.manage` confirms it in the calendar. Confirming creates whatever is missing and the appointment in one
  transaction, and the usual appointment confirmation goes out. Rejecting sends an email (`BOOKING_REJECTED`) with the front
  desk's message.
- A time is free if any lift in use is left (`bookingDays`, in `packages/shared`). Appointments without a lift and pending
  requests take away any one of them. On requesting it, it is checked again with the settings row locked, so two people at once
  do not both take the last slot.

## Security of the page

- The workshop comes from the address, never from the body. A non-existent address and a page that is off give the same 404.
- Only the free times are shown: neither how many lifts there are nor who has the rest. The answer is the same if the plate,
  the email or the phone are already known; only the front desk sees that warning.
- A vehicle with an owner keeps its own even if someone else types its plate. The appointment, and its notice, go under the name
  of the registered owner, and the front desk sees it before confirming.
- Against abuse: 8 requests per hour and IP, a honeypot field for robots, a maximum of 100 pending per workshop and no email
  until a person answers, so that it cannot be used to write to third parties.

## Limits

- It does not offer the workshop's closing days (ADR 0073); a person's holidays do not take away times.
- Every day has the same hours, and the days are Monday to Friday, to Saturday or to Sunday.
- Someone using many different connections can fill slots with false requests up to the maximum. If it happens, the next step
  is to confirm the email before reserving the time.
