# ADR 0064: Importing lists from a CSV

[Castellano](../../adr/0064-importar-desde-csv.md) · **English**

Status: accepted (block 2 of the December improvements, 25/12/2026).

## Context

A workshop that is starting out already has its customers, vehicles and parts in another program or in Excel. Copying them by hand is
the biggest obstacle.

## Decision

- **Five lists**: customers, suppliers, vehicles, customers' machines and parts, declared in `IMPORTS` (`packages/shared`) with the
  column names recognized in Spanish, Catalan and English. The person can change the matching.
- **A single path** (`POST /imports/:kind`): without `confirm` it makes the same journey and does not write. The whole file is sent, not
  the rows already read, so that the API validates everything by itself with the schemas used for new records.
- **It only adds.** What already exists is counted and left alone, so repeating the corrected file is safe. Rows with problems do not
  prevent the rest from being imported, and everything created goes in one transaction with a lock per workshop.
- **Stock**: only for new parts and always with its `StockMovement` (`InventoryService.openingStock`).
- **CSV and not Excel**: it avoids a dependency that reads outside files. The web app detects an `.xlsx` and explains how to save it.

## Consequences

A customer without a tax ID is recognized by name: two people with the same name and no tax ID are imported as one. A number with a
single dot followed by three digits ("1.234") is read as one thousand two hundred and thirty-four. Limits: 5 MB and 5,000 rows. The
workshop's own fleet is not imported.
