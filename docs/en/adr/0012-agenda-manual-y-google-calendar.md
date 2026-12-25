# ADR 0012: Calendar events and copy in Google Calendar

[Castellano](../../adr/0012-agenda-manual-y-google-calendar.md) · **English**

Status: proposed (pending review by Ricard)

## Context

The calendar only had appointments, and they had to be created from the vehicle's page. The workshop also needs to note
down what is not an appointment (meetings, visits, closing days), and each person should be able to see the calendar in
their own Google Calendar.

## Decision

- `CalendarEvent`: title, start, end, place and description. The API receives the duration in minutes and stores the end;
  moving only the start keeps the duration. A `CHECK` prevents it from ending before it starts. Events may overlap.
- The link is **per user and workshop** (`GoogleCalendarLink`), with OAuth and the minimum permission
  (`calendar.events`). The `state` is signed with HMAC, tied to the user and the workshop, and expires after 10 minutes.
  The refresh token is stored encrypted (AES-256-GCM, key derived from `GOOGLE_CLIENT_SECRET`): changing that secret means
  linking again.
- **One way only**: from the workshop to Google. What is changed in Google does not come back, and is overwritten when the
  event changes here.
- What is copied is decided at two levels: per type in the link (appointments, events, services) and one by one with
  `googleSync` on each appointment or event.
- `apps/worker` (`google-calendar.ts`) copies every 30 seconds, from yesterday to 90 days ahead. There is no queue: it
  compares what should be there with what is noted in `GoogleCalendarItem` (a hash of the content) and only calls Google if
  something changes. The event's id in Google is ours without hyphens, so repeating a write does not duplicate it.
- Neither the customer's phone nor email goes out to Google; their name, the plate and the reason do.
- On unlinking, or if the user loses access to the workshop, the worker deletes what is in the future, revokes the
  permission and removes the row.
- Without `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` the screen says it is not enabled and nothing is called.

## Consequences

- A Google application in "Testing" status loses the permission after 7 days and has to be linked again. For real use it
  must be published and pass Google's verification.
- The customer's name goes out to a third party: before using it with real data, its data protection implications must be
  assessed.
- The same migration makes the invoice's work order optional (`Invoice.workOrderId`) for invoices made by hand, and removes
  the vehicle from the default text of the invoice notice.
