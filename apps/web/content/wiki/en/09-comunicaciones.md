# Communications with the customer

Automatic notices by email or WhatsApp when something happens that matters to the customer (invoice issued, quote sent, vehicle ready, appointment confirmed), reminders before a date (the appointment, the ITV inspection and the next service) and one-off broadcasts that you decide on (marketing or a general notice).

For the ITV and service reminders to go out, enter those dates in the vehicle’s record.

All of this lives on one screen, **Communications**. At the top you choose who they are for:

- **To customers:** what leaves the workshop, with four tabs: **History**, **Notices**, **Templates** and **Broadcasts**.
- **To the team:** the bell’s notifications, which only your team sees inside the application.

There is no longer a separate Settings screen for this; the old link (`/ajustes/comunicaciones`) brings you here.

## Notifications to the team

The list says which notifications there are and who receives each one. They all start turned on, and the administrator can **turn off** the ones they do not want: that notification stops reaching the whole workshop until it is turned on again. It changes nothing about what customers receive.

## Overdue invoices

The **Invoice overdue** notice is an email reminder of an outstanding payment, sent as many days after the due date as you choose, with the invoice attached. It starts **turned off**: turn it on in the notices tab. You can have several, for example at 3 and 15 days. It does not go out if the invoice has been paid or corrected, and if there is a partial payment it only claims what is left. Turning it on does not chase old invoices.

## Rules and templates

Each type of notice has one or more **rules**: when it is triggered (at once, some time after the event, some time before the date, or by hand), which channel is tried first and which one if that fails, and the hours in which it can be sent.

![Notice rules: type, trigger, channel and sending hours](/wiki/avisos-reglas.png)

Each rule points to an editable **template**, with variables such as `{{cliente}}` (customer) or `{{matricula}}` (plate) that fill themselves in; each workshop has default templates in Spanish, Catalan and English, ready to use and to edit.

![Template editor, with its subject, body and the variables available](/wiki/avisos-plantilla.png)

## Customer preferences and consent

The customer’s record shows, and lets you change, which channel they prefer and whether they have given consent for each category of notice (transactional, marketing…). Without that consent, a marketing notice is not sent.

![A customer’s communication preferences](/wiki/cliente-comunicaciones.png)

## History

Every message is recorded with its status: scheduled, sent, delivered, read, failed or skipped (and why, if skipped: the rule was turned off, there was no consent, the address was not valid…).

![Communications history with its status](/wiki/comunicaciones-historial.png)

## Connecting WhatsApp

WhatsApp needs a business account at Meta. Until it is connected, its notices go out by the fallback channel.

1. Whoever manages the server sets up Meta’s credentials (see ADR 0015).
2. In **Templates**, copy the text for Meta of each one and create it there. When Meta approves it, write its name in the template.
3. In **Notices**, press **Connect WhatsApp** and enter the number’s identifier.

## Broadcasts

In the **Broadcasts** tab you send a one-off notice to a group of customers, without any event triggering it: for example, that the workshop is closing for a few days, or a promotion.

1. Choose the **category** (service or promotion: a promotion only reaches those who have consented to marketing), the **channel** (and a fallback, in case the first fails) and when it is sent.
2. Choose who gets it: **all customers**, those with an **open work order**, those who have visited in the **last months** (you choose how many) or a **selection** of yours, customer by customer.
3. Write the subject and the text, with the same variables as a template.

Scheduling it works out the list of recipients there and then, and each one gets their own message in the **History**; anyone without consent or a valid address on that channel is skipped from the start. While something is still to be sent, you can **cancel** it. A WhatsApp broadcast goes out by email anyway, because WhatsApp only lets you start a conversation with an approved template, and a broadcast is free text.

![New broadcast form, with its text and recipients](/wiki/comunicados.png)

## What is missing

There is no “send now” button yet for manual rules.
