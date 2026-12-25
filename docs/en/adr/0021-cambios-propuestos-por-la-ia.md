# ADR 0021: New records and edits proposed by the AI and confirmed by the person

[Castellano](../../adr/0021-cambios-propuestos-por-la-ia.md) · **English**

Status: accepted (requested by Ricard on 24/12/2026: the AI and the MCP should also allow creating and editing records). Changes
ADR 0018, where no tool changed workshop data.

## Context

A model picks the wrong record, makes up a missing value and may obey a text written by a customer in a record. If it saved on
its own, those mistakes would end up in the database without anyone seeing them.

## Decision

- **The AI proposes and the person saves.** `propose_change` validates the change and leaves it in `AssistantChange` as pending.
  It does not touch the record. The person saves it in the web app, where they see each field with its previous and new value.
  What is shown comes from the API, not from the model's text.
- **Neither the model nor the MCP key can confirm.** Saving is a route (`POST /assistant/changes/:id/save`) that asks for the web
  session, and no tool calls it. In the chat, the card appears in the answer; what is proposed through MCP waits in
  `/mi-cuenta#cambios`.
- **Same path as the screen.** `CHANGES` declares per type the permission and the Zod schema of its form, and saving calls the
  same service. The permission is checked on proposing and again on saving.
- **Only its owner** sees, saves or discards a proposal. A shared chat only stores its id, without the data.
- **It does not overwrite someone else's work.** If a field has changed since the proposal, saving gives a 409. It expires after
  seven days, and two clicks at once save only once. Repeating the same new record returns the pending one or says that it has
  already been saved.
- **It is recorded in the audit log** as `assistant.create` or `assistant.update`, under the name of whoever confirmed it.
- **What it can do:** customers, vehicles, appointments, work orders, their tasks, parts, suppliers and machines. **What it
  cannot:** delete, change the status of a work order, move stock, invoice, take payments, or touch users, permissions or
  settings.

## Consequences

- A new type is added to `CHANGE_TYPES`, to `CHANGES` and to the `assistantChanges.*` texts. A new field in a form already
  included only needs its text; the guide of fields the model reads comes from the schema.
- Each record is one proposal: a new customer with their car makes two, because the car needs the customer's id.
- An appointment saved this way may notify the customer just as from the calendar; the card says so before saving.
- A small local model gets simple things right, but may confuse people with similar names or the day of the week. That is why the
  card shows the record's name and the date with its weekday.
- If the server goes down between marking the proposal and saving the record, it is left as saved without being so.
