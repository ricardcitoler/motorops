# 0053. Servicing by hours of use

[Castellano](../../adr/0053-mantenimiento-por-horas.md) · **English**

Date: 2026-12-25 · Status: accepted

## Context

A forklift is serviced every so many hours of use, not only every so many months. The application let you note "next at hours" (`nextDueHours`), but nothing read it: the warning only looked at the date. Besides, that field served two different purposes, when this service is due and when the next one is.

## Decision

- `MachineIntervention.dueHours`: at how many hours **this** service is due. `nextDueOn`/`nextDueHours` are left only for the next one, which is created on closing if a date, some hours or both are given.
- `serviceDue` (shared) decides whether it is due, and is the only rule: whichever comes first, the date or the hours; at 50 hours or less it warns that it is getting close. It is calculated on reading from the machine's hour meter, not stored.
- The meter is updated with "Record hours" (`fleet.service`, so by mechanics too), on closing a job and on the handover and return sheets. It only goes up.
- The warning appears in the fleet list and record and on the home page, next to the returned machines still to be checked.

## Consequences

- Without meter readings there is no warning by hours. Daily use is not estimated: with few readings it would give made-up dates.
- The customer is not notified, nor is any email sent; it is an internal warning for the workshop.
