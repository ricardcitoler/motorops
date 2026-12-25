# ADR 0011: Repairs and servicing of the machinery

[Castellano](../../adr/0011-mantenimiento-de-la-maquinaria.md) · **English**

Status: proposed (pending review by Ricard)

## Context

The machines in the fleet (ADR 0010) break down and are serviced. For each one the workshop needs to know where it is
right now, what has been done to it (fault, work, parts, who did it, who reported it and where it was carried out) and
when the next service is due, with enough notice to get organized.

## Decision

- `MachineIntervention`: a repair or a service of a machine, numbered per workshop (`IM-00001`). It carries the fault
  (`fault`), the work done (`work`), where it is carried out (`WORKSHOP | CUSTOMER_SITE | ROADSIDE`, with the address or
  the kilometre point when it is not in the workshop), the hour reading, labour in minutes, the external cost (tow truck,
  another workshop) and who reported it: an `Employee` of the workshop (`reportedById`) or an outsider by name
  (`reportedByName`).
- States `PLANNED → IN_PROGRESS → DONE`, plus `CANCELLED` (`INTERVENTION_TRANSITIONS` in shared, like work orders).
  Starting it leaves the machine in `MAINTENANCE` and closing it returns it to `AVAILABLE`, never overwriting
  `ON_CONTRACT` or `SOLD`, which remain the contracts' business.
- Several employees per job (`MachineInterventionTechnician`, unique per job and employee) and parts noted down
  (`MachineInterventionPart`, unique per job and part). Parts do **not** leave the warehouse when noted: they leave when
  the job is closed, in the same transaction, with `InventoryService.machineConsumption` (`CONSUME` movements with the
  idempotency key sent by the web app), so sending the closing again does not deduct twice. Each line stores the average
  cost at that moment.
- Recurring servicing: closing a service with `nextDueOn` creates, in the same transaction, the next job already `PLANNED`
  for that day. That makes the next service a real row, not a loose field: it appears in the day's calendar
  (`?plannedOn=`), gives a warning in the fleet list once its day has passed (`overdue`), and can be rescheduled or
  cancelled like any other. A repair does not set a next service (422).
- Where the machine is (`MachineDto.whereabouts`) is derived, not stored: if there is a job in progress outside the
  workshop it is `FIELD` (with the place), if it is in the workshop `WORKSHOP`; otherwise, the active contract places it
  with its customer (`CUSTOMER`) and, failing that, it is `WAREHOUSE`, `SOLD` or `RETIRED` depending on its status. A
  derived value never goes out of date.
- Permissions: `fleet.view` (now mechanics too, who see the machine and its servicing), `fleet.service` to create, work on
  and close jobs (the office does not touch them) and `fleet.viewContracts` to read contracts, which mechanics cannot see:
  the machine yes, what was agreed with the customer no.

## Consequences

- History is not edited: a closed job accepts no changes or new parts (409); what was wrong is corrected with another job,
  like the rest of the ERP's history.
- The cost of a job (parts at average cost plus external cost) is only visible to roles with `fleet.viewCost`, like the
  machine's purchase cost.
- Labour is noted by hand in minutes. Real booked time (`WorkSession`, ADR 0004) hangs from work orders, which are for
  customers' vehicles; unifying them would require a fleet machine to be able to open work orders.
