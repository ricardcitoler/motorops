# ADR 0067: Salesperson role

[Castellano](../../adr/0067-rol-comercial.md) · **English**

Status: accepted (Ricard asked for it on 25/12/2026).

## Decision

- Built-in role `SALES`, assigned like the others, which can be copied to adjust it.
- It handles customers, vehicles, calendar, notice consent, fleet contracts and catalogue. It reads work orders, stock, quotes and
  invoices, because it needs to know what each customer has, what is being done to it and what they owe.
- It has no cost permission (`inventory.viewCost`, `fleet.viewCost`, `employees.viewCost`), nor employees, time, purchasing, analytics,
  audit log or settings. Nor does it prepare quotes or invoices or record payments.
- `sales-role.e2e-spec.ts` puts recognizable costs in a workshop and looks for them in every API read listed in OpenAPI and in the
  assistant's tools. A new read route without parameters enters the test by itself.

## Consequences

The CSV export uses the same reads, so its cost columns come out empty. It does see contract prices: that is what it negotiates. Machine
offers, once they are made, will need their own permission and for it to be given to this role.
