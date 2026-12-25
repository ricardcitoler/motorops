# ADR 0017: Custom dashboards and charts

[Castellano](../../adr/0017-paneles-y-graficos-propios.md) · **English**

Status: proposed (pending review by Ricard)

## Context

The analytics page is the same for every workshop, and any change to a chart depends on a new version. Each workshop wants
to follow different figures, remove what it does not look at and share its dashboard with the team.

## Decision

### A data catalogue, with no GraphQL or free SQL

- `METRICS` (`packages/shared/src/metrics.ts`) declares the data that can be drawn: measures, dimensions, unit and
  permission of each. `POST /analytics/query` receives a query on that catalogue (dataset, measure, grouping, split and
  filters), validates it with Zod and translates it with constant SQL fragments (`analytics/metric-sources.ts`). Only
  parameterized values from the request reach the database.
- GraphQL was ruled out: it settles which fields are read, not how they are added up or grouped, and the permissions would
  have to be repeated in each resolver. Free SQL was ruled out because no text filter guarantees isolation between workshops.
- The workshop comes from the session and is always added to the query. Work orders also go through `workOrderScopeSql`, the
  SQL equivalent of `workOrderScope`.

### Dashboards

- One `Dashboard` table with the cards in JSON (`widgets`), validated with `widgetSchema` on writing. A card is always read
  and saved with its dashboard, so a separate table added nothing.
- A dashboard belongs to whoever creates it. Sharing it (`dashboards.share`) shows it to the whole workshop, and only its
  owner changes it; the rest can copy it. The home dashboard is per owner (partial unique index).
- **Sharing a dashboard does not share the data.** Each card is calculated with the permissions of whoever is looking; if
  they cannot see the data, the card says so and no figure arrives.
- The general analytics page stays the same and is the starting point: "Customize" creates a copy. Four charts that combine
  two datasets are not in the catalogue and are offered ready-made (`PRESET_WIDGETS`).

### Drawing

- Closed shapes (figure, columns, lines, bars and table) with rules in `chartWidgetSchema`: averages are not stacked, lines
  and columns go over time, and a figure is not grouped. The editor only offers what fits.
- At most four coloured series; the rest is added up in "Others", in grey.

## Consequences

- A new dataset is added in three places that check themselves: the catalogue, its SQL (TypeScript forces every measure and
  dimension to be translated) and its names in `messages/*.json` (`check-messages.mjs`).
- There are no custom formulas, nor charts combining two different datasets. If they are requested, the place is the catalogue.
- The assistant and the MCP server use this same catalogue.
