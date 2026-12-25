# ADR 0062: What a customer owes

[Castellano](../../adr/0062-lo-que-debe-un-cliente.md) · **English**

Status: accepted (block 2 of the December improvements, 25/12/2026).

## Context

The customer's page showed their details and vehicles, but not their work orders, invoices or contracts. Adding up what they owe
revealed a bug: an unpaid invoice cancelled out by its corrective invoice still counted as outstanding everywhere.

## Decision

- **Outstanding = total + issued corrective invoice − paid**, never below zero on a corrected invoice. A draft corrective invoice does
  not deduct yet. In SQL it is `DUE` (`billing.service.ts`), used by the `open` list, the limit of a payment and the customer's page.
- **`RECTIFIED` status** ("Corrected") for an invoice that is no longer owed without having been fully paid.
- **`GET /customers/:id/account`** (`billing.view` permission) gives what is outstanding and what is overdue. The work order and invoice
  lists accept `customerId`, and the page shows them in tabs according to the permissions of whoever is looking.

## Consequences

If a paid invoice is corrected, the money to give back does not show as the customer's balance: the application does not record refunds.
