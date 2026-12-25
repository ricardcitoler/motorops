# ADR 0051: Job sheet at the customer's premises

[Castellano](../../adr/0051-parte-de-trabajo.md) · **English**

Date: 2026-12-25. Status: accepted.

## Context

Fleet breakdowns (ADR 0011) recorded the work and the parts, but not photos or the customer's signature, and they could not be charged. Whoever repaired at the customer's premises still needed a paper job sheet.

## Decision

- The job **is** the job sheet: it has its own page (`/flota/intervenciones/[id]`) and there is no separate document.
- **Who it is for** (`customerId`) is filled in with the customer of the active contract and can be changed by hand.
- **Photos**: the same attachments as a work order or a vehicle (`Attachment.interventionId`).
- **Signature**: only with the job closed. As a closed job is no longer edited, what was signed cannot change, and a trigger makes the signature unalterable. The PDF is generated on request, for the same reason.
- **Invoice**: one draft per job (unique index) with labour at the workshop's rate and parts at their selling price. The lines do not point to the product, because the parts already left the warehouse when the job was closed.

## Consequences

- Travel and external cost do not go onto the invoice by themselves: they are added to the draft.
- If the contract includes maintenance, it is the person who decides not to invoice it; the program does not prevent it.
- A customer's own machine (ADR 0050) is repaired with a work order, which already has photos, signatures and an invoice.
