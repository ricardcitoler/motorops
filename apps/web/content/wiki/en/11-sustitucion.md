# Courtesy cars

The workshop’s own cars, lent to customers while theirs is being repaired.

![Courtesy cars, with who has each one and when it is due back](/wiki/sustitucion.png)

## Loans

Each courtesy car has a status (available, under maintenance or retired); whether it is out right now is worked out from whether it has an open loan, not a separate status. A loan records the departure and the return with kilometres and fuel level and, optionally, the work order it is for.

The same car cannot be lent twice at once: the database itself prevents it, not just the screen. When it is collected, the loan is closed and the car’s kilometres are updated in the same step.

## Who can do what

Most roles can see the courtesy cars and their loans; managing the cars (adding, maintenance, retiring) is for whoever manages the fleet, and lending or taking back a car at the counter is for reception.
