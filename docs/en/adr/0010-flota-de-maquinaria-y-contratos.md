# ADR 0010: Machinery fleet and contracts (rental, sale, contract hire and leasing)

[Castellano](../../adr/0010-flota-de-maquinaria-y-contratos.md) · **English**

Status: proposed (pending review by Ricard)

## Context

Besides repairing, the workshop owns machinery (forklifts, pallet trucks, stackers, electric vehicles and attachments
such as clamps) that it rents, sells or lets on contract hire or leasing to its customers.

## Decision

- `Machine`: a machine owned by the workshop with a unique fleet number (`code`), category, power source, capacity, hour
  meter, purchase data and reference rates. Its `status` is `AVAILABLE`, `ON_CONTRACT`, `MAINTENANCE`, `SOLD` or
  `RETIRED`; `ON_CONTRACT` and `SOLD` are only set by contracts, and by hand it only moves between the other three.
- `FleetContract`: a contract for one machine with one customer, numbered per workshop (`CF-00001`) in the transaction
  that creates it. Type `RENTAL | SALE | RENTING | LEASING`; states `DRAFT → ACTIVE → CLOSED` and `CANCELLED` from draft
  or active (`CONTRACT_TRANSITIONS` in shared). Calendar dates (`date`), amount per period (`DAY | WEEK | MONTH`; a sale
  is `ONE_OFF`, contract hire and leasing are monthly), deposit, residual value (leasing only), finance company and
  maintenance included.
- Activating, closing and cancelling lock the machine's row (`FOR UPDATE`) and change its status in the same transaction,
  with an `AuditEvent`. Closing sets the actual last day (today by default) and passes the return hour reading to the machine.
- PostgreSQL prevents two live contracts (draft or active) for the same machine on overlapping dates
  (`EXCLUDE ... daterange(startDate, endDate, '[]')`, no end = open), a repeated serial number (partial index) and
  inconsistent amounts or hour readings (`CHECK`).
- Permissions: `fleet.view` (everyone except mechanics), `fleet.manage` (machines: admin, front desk, workshop manager),
  `fleet.contracts` (admin, front desk, office) and `fleet.viewCost` (purchase cost: admin and office).
- The expected total (`expectedTotal`) is calculated in shared with exact cents; it includes neither the deposit nor the
  purchase option.

## Contract PDF

`GET /fleet/contracts/:id/pdf` generates it on request with pdfkit (it is not stored: it always reflects the current state; draft and cancelled carry a watermark) with guideline clauses per type. The `/flota/contratos/:id` page shows it in an `iframe` with the browser's viewer, plus "Open in another tab" and "Download" (`?download=1`).

## Out of scope (for now)

Invoicing contract instalments, preventive fleet maintenance by hours, signing the contract on a tablet, and having the
general search find machines.
