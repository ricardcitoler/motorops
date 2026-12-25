# ADR 0073: Holidays, absences and closing days

[Castellano](../../adr/0073-vacaciones-ausencias-y-festivos.md) · **English**

Status: proposed (pending review by Ricard)

## Context

The application did not know who was going to be away or which days the workshop closes: the online booking page offered times on public
holidays, and holidays were tracked elsewhere.

## Decision

- `Holiday`: a day on which the workshop closes. Closing for several days is several rows. The ten public holidays common to all of Spain
  are added with a button (`nationalHolidays`, Good Friday calculated); regional and local ones, by hand.
- `Absence`: calendar days, both included. Whoever organizes the shifts (`shifts.manage`) records it already approved; the rest request it
  from "My day" and wait for an answer. PostgreSQL prevents two of the same employee from overlapping (`EXCLUDE` with `daterange`), except
  those not approved.
- Only that person and whoever sees everyone's time can see the reason. The API tells the front desk who is away, not why.
- Online booking does not offer closed days (`bookingDays`). The calendar and the planning screen warn of closing days and of who is away.
- Requesting and answering leave a notification in the bell (ADR 0072); approving, not approving, recording and removing, an `AuditEvent`.

## Limits

- It does not calculate how many days each person is entitled to: that depends on the contract and the collective agreement. It only adds
  up the working days used, Monday to Friday.
- It does not prevent giving an appointment by hand on a holiday or with someone who is away: it warns.
- Absences do not take times away from online booking, which depends on the lifts.
- It is not a legal working-time record, nor does it certify compliance.
