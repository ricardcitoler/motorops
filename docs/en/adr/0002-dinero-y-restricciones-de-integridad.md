# ADR 0002: Money, uniqueness per workshop and constraints in the database

[Castellano](../../adr/0002-dinero-y-restricciones-de-integridad.md) · **English**

Status: accepted (phase 1, December 2026).

## Decision

- **Money**: `Decimal` in PostgreSQL (`numeric(10,2)` for hourly costs). In the API it travels as decimal text (`"18.50"`), validated with `moneySchema` from `packages/shared`; never as a JavaScript `number`. The web app only formats it for display.
- **Wage data**: `hourlyCost` only leaves the API for roles with `employees.viewCost` (Administrator and Office); everyone else gets `null`. Hiding it in the web app is not enough.
- **Uniqueness per workshop**: number plate (normalized to upper case without spaces or hyphens), employee code and VIN are scoped to the workshop with unique indexes `(organizationId, ...)`. The VIN is optional, so its index is partial (`WHERE vin IS NOT NULL`), hand-written in the migration. A uniqueness violation (Prisma's P2002) is answered with a 409.
- **References across workshops impossible in the database**: `Vehicle → Customer` and `Employee → Membership` use composite FKs `(organizationId, id)`. Even if a service forgot to check it, PostgreSQL would reject a vehicle with another workshop's customer. The service checks first so as to answer 404 instead of an FK error.
- **Invariants in CHECK**: non-negative mileage, year between 1900 and 2100 and non-negative hourly cost.
- **No deletion** of customers, vehicles or employees: employees are deactivated (`active: false`). The FKs are `ON DELETE RESTRICT`.
