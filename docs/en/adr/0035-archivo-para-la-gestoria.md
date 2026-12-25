# ADR 0035: Quarterly file for the tax adviser

[Castellano](../../adr/0035-archivo-para-la-gestoria.md) · **English**

Status: accepted (proposal 7 of the review, approved by Ricard on 24/12/2026).

## Context

Every quarter the tax adviser (*gestoría*) asks for the invoices issued, those received and the payments. Several lists had to be
exported, and the CSV neither separates VAT by rate nor includes the payments.

## Decision

- **One Excel file with four sheets** (summary, issued, received and payments): a CSV does not hold several tables in one file.
- **The API gives the data and the web app builds the file** (`GET /reports/advisor-export`, `exportar/gestoria/route.ts`), as in
  the other exports, because the texts and the language are in the web app. It is written with `write-excel-file`.
- **One row per invoice and VAT rate.** Output VAT is calculated with `documentTotals`, just as on issuing; input VAT is copied from
  the lines, because what the supplier's invoice says takes precedence.
- **The customer's name and tax ID are those of the copy stored on issuing**, not those of their record today.
- **Permissions:** `billing.view`; for received invoices, `purchases.view` as well.
- Drafts are not included, and the summary says how many received invoices are still unrecorded.

## Consequences

It is a working list, not an official register or a tax agency form. Payments to suppliers are not included.
