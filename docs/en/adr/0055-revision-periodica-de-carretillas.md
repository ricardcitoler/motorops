# 0055. Periodic forklift inspection

[Castellano](../../adr/0055-revision-periodica-de-carretillas.md) · **English**

Date: 2026-12-25 · Status: accepted

## Context

A forklift workshop inspects its own trucks and its customers' every so often and leaves a written sheet. The INSST (Spain's occupational safety institute) publishes a model in [NTP 715](https://www.insst.es/documentacion/colecciones-tecnicas/ntp-notas-tecnicas-de-prevencion), a good practice guide that is not mandatory.

## Decision

- `MachineReview`, of a fleet machine or of a customer's (`Vehicle.kind` MACHINE), never of both (`CHECK`). The work order's inspection sheet (ADR 0041) stays for cars: its points and its audience are different.
- The points are in `REVIEW_ZONES` in shared, written in our own words after reading the guide. What the machine does not have is left unmarked, and the PDF says so.
- Only one unfinished sheet per machine (partial index): opening another returns the existing one. On finishing it you choose whether the machine can work and when the next one is due, and from then on it does not change (trigger).
- "Do not use until repaired" leaves an available machine "to be checked", so that it is not rented. It does not touch one already under contract: the workshop decides.
- The next date gives a warning on the home page 15 days ahead, also for customers' machines: it is a reason to call them.
- The tablet checklist (`components/check-sheet.tsx`) is the same one as for handover and return.

## Consequences

- The screen, the PDF and this note say that the sheet is an aid for the workshop and does not certify compliance with any regulation.
- The proposed date, one year, is only an editable starting point.
- No photos or signature; if they are needed, `Attachment` and the handover signature already solve both.
