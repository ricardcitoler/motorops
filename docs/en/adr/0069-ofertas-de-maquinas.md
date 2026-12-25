# ADR 0069: Machine offers from the catalogue

[Castellano](../../adr/0069-ofertas-de-maquinas.md) · **English**

Status: accepted (block 2 of the December improvements, 25/12/2026).

## Context

The catalogue said which machine to offer, but the offer was written elsewhere, and nobody knew who had to be called back.

## Decision

- **`MachineOffer`** (`OM-` code, numbered per workshop) with one or more proposals (`MachineOfferLine`): a catalogue model, the type of
  deal (the same types as a fleet contract), price before tax, term and maintenance. **There is no total**: the proposals are usually
  alternatives the customer chooses from.
- **Once sent it is closed.** The PDF is generated in the same transaction, with the offer locked, and stored in `MachineOffer.pdf`:
  sending or opening it again shows what the customer received even if the catalogue sheet changes later. To offer something else, make
  a copy.
- **It goes out like an order to a supplier** (ADR 0061): a `MACHINE_OFFER` `MessageDelivery` without rule, template or consent, with the
  destination and text written by whoever sends it. It is not a broadcast: it answers someone who has asked for a price. "Mark as sent by
  hand" sends nothing.
- **Follow-up**: each contact is noted down (`MachineOfferContact`, not edited) with the date of the next one. Open offers whose date has
  come appear on the home page of whoever can see offers. Nobody else is notified, nor is the customer written to automatically.
- **Expired is calculated** (sent and past its validity). It can still be closed, because accepting late is the workshop's business, but
  not sent again.
- **Accepting it creates nothing.** "Create contract" opens the usual form with what was agreed; the person chooses the fleet machine,
  because the offer is for a model and the contract for a unit.
- **Permissions** `offers.view` and `offers.manage`. The price is a selling price: what it costs the workshop appears nowhere.

## Consequences

A model that is on an offer cannot be deleted from the catalogue. The customer does not accept from a link, as with the workshop's quote:
whoever looks after them records the answer.
