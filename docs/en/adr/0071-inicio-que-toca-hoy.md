# ADR 0071: The home page says what is on today

[Castellano](../../adr/0071-inicio-que-toca-hoy.md) · **English**

Status: proposed (pending review by Ricard)

## Context

The home page mixed the month's figures with the day's work and showed "7 open" next to "13 in the workshop" without explaining the
difference (the completed ones nobody has collected).

## Decision

- `GET /reports/today` returns four lists, each with its total and cut to 50, only if the role can see it:
  - **Deliveries**: promised for today or earlier and not delivered, and completed ones still in the workshop.
  - **Calls**: appointments requested online, quotes sent before today without an answer, and vehicles that are ready with no notice sent
    or under way.
  - **Parts arriving**: sent orders whose expected date is today or has passed, with the work orders waiting for them.
  - **Stopped work**: on hold, and in progress without time or changes for four days (a weekend does not count as stopped).
- The page separates the day (at the top, refreshing itself) from the "Month's figures", which keep their picker.
- "Open work orders" also says how many are ready for collection; the sum is what is in the workshop.

## Limits

- Calls are not marked as done: they leave the list when the customer answers, the appointment is confirmed or the vehicle is delivered.
- An order without an expected date does not appear.
