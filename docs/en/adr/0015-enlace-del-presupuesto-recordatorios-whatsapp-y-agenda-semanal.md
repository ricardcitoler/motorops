# ADR 0015: Quote link, reminders, WhatsApp and weekly calendar

[Castellano](../../adr/0015-enlace-del-presupuesto-recordatorios-whatsapp-y-agenda-semanal.md) · **English**

Status: proposed (pending review by Ricard)

## Context

Customers accepted the quote by phone or at the counter and someone in the workshop wrote it down. There were no notices
before a date (appointment, ITV inspection, service), WhatsApp was prepared but had no sender, and the calendar was only
seen by day, without knowing which lift or person each appointment goes to.

## Decision

### Quote by link

- Sending a quote creates `Quote.publicToken` (32 random bytes) and the notice carries `quoteUrl`
  (`/presupuesto/<token>`). Whoever has the link sees that quote and decides; no account is needed.
- `GET/POST /public/quotes/:token` are `@Public()` and rate-limited. The workshop comes from the quote the token points to.
  The response carries no ids, internal notes or who prepared it.
- It only decides on a quote that has been sent, is still valid, is the latest version, and whose work order is neither
  cancelled nor delivered. That is checked in the `UPDATE` itself, so two clicks at once give a single acceptance.
- The decision follows the same path as the workshop's (it approves the work order, replaces the other versions,
  `AuditEvent`), but with a null actor and the IP in the audit log. That is why `AuditEvent.actorUserId` and
  `WorkOrderTransition.actorUserId` accept null: the interface shows it as "The customer, from their link".
- The API only gives the link to whoever has `quotes.manage`. In the notice history and the template preview, which more
  roles can see, it goes without the code (`hideQuoteToken`).

### Reminders

- Types `APPOINTMENT_REMINDER`, `ITV_DUE` and `SERVICE_DUE`, with a `BEFORE` trigger and the notice period in
  `offsetMinutes`. The dates are `Vehicle.itvDueDate` and `Vehicle.nextServiceDate` (calendar days, by hand).
- The worker plans them (`reminders.ts`) on starting and every 5 minutes: it looks for what has come into range and creates
  the `MessageDelivery`. The key (`reminderKey`) carries the date being reminded: repeating the search does not duplicate
  the notice, and if the date changes, the old notice is discarded when about to be sent and another is created.
- With several rules of the same type (30 and 7 days), a date noted down late only gets the one that applies.

### WhatsApp

- A sender for Meta's Cloud API in the worker. Outside an open conversation Meta only accepts approved templates, so each
  of our templates stores the name of theirs (`waTemplateName`) and its variables travel as named parameters
  (`customerName` → `customer_name`).
- It is connected if the server has `WHATSAPP_TOKEN` and the workshop its `whatsappPhoneNumberId`. If anything is missing,
  the template name included, it goes out through the fallback channel, as before.
- `POST /webhooks/whatsapp` receives delivered, read and failed, with Meta's HMAC signature over the original body. Changes
  only move forward: a repeated or late one does not overwrite a later one. Without secrets in the `.env`, the route gives
  a 404.

### Weekly calendar

- `Lift` and `Appointment.liftId/employeeId`, optional. An `EXCLUDE` prevents two live appointments at once on the same
  lift. The mechanic may overlap: it is a forecast, not attendance.
- `/agenda?vista=semana&por=elevador|mecanico`. `GET /agenda-employees` only gives code and name, because the front desk
  hands out appointments but does not see the employees' records.

## Turning WhatsApp on

1. A Meta business account with WhatsApp Business and a registered number.
2. In the `.env`: `WHATSAPP_TOKEN` (permanent), `WHATSAPP_APP_SECRET` and `WHATSAPP_VERIFY_TOKEN` (a made-up text).
3. In Meta, the webhook to `https://<domain>/api/v1/webhooks/whatsapp`, subscribed to `messages`.
4. Register each template there (the Templates screen gives the text with the variables as Meta wants them) and, once
   approved, put its name in ours.
5. In Communications › Notices, "Connect WhatsApp" with the number's identifier.

## Consequences and limits

- It has not been tested against Meta: the account and the credentials are missing. It is tested with simulated responses.
- The Meta token belongs to the server and the number to each workshop. The number is unique, but nothing checks that it
  belongs to the workshop typing it: with more than one real workshop on the same server, whoever runs it must do the setup.
- Broadcasts are free text, which Meta does not accept for starting a conversation: they still go out by email.
- A message that Meta accepts and then fails to deliver is left in error; it is not retried by email.
- The link is a key: whoever gets it forwarded can decide. It stops working for deciding when it expires, when a decision
  is made or when another version is sent, but it still shows the quote.
- The workshop gets no notice when the customer decides: it sees it on the work order and the quote.
- This is not an electronic signature: it stores the name typed, the date and the IP.
