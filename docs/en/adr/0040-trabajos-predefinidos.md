# ADR 0040: Job templates

[Castellano](../../adr/0040-trabajos-predefinidos.md) · **English**

Date: 2026-12-25. Status: accepted.

## Context

A workshop repeats the same jobs (oil, brakes, service), and each quote was put together task by task and part by part.

## Decision

- **`JobTemplate` with its tasks (minutes) and its parts (quantity).** It stores no prices: they come from today's hourly rate and selling price, with the same functions as the quote (`laborLine`, `partLine`).
- **Adding it to a work order copies everything in one transaction** (`POST /work-orders/:id/job-templates`): it creates the tasks, reserves the available parts and adds the lines to the draft, or opens a new version if the last quote has already been sent. Changing or deleting the template does not touch what has already been quoted.
- **The same job is not added twice to a work order** while any of its tasks remain (`WorkTask.jobTemplateId`, with the work order locked). That field is informative and has no foreign key, so that the template can be deleted.
- **What is not in the warehouse is quoted all the same.** It is only reserved if the whole quantity is there, `QuoteDto.missingParts` warns of what is missing, and a new version of the quote carries over what was quoted beyond what is reserved.
- **No new permissions.** They are used by whoever has `quotes.manage`; they are created and edited by whoever also has `workOrders.manage`. The front desk can add a job to a work order even if it cannot create separate tasks: the manager has defined them.
- `POST /job-templates/base` loads three starting jobs, without parts and with approximate times.

## Consequences

- A template with parts only leaves no task, so that repetition check does not cover it.
- The missing parts warning does not order the part: it is ordered from the work order, where it is reserved on receipt.
