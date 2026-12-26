# Time tracking

MotorOps separates two things that often get mixed up:

- **Attendance** (`Attendance`): when each employee arrives, leaves and takes a break. This is clocking in and out.
- **Time on jobs** (`WorkSession`): the time actually spent on a work order, with an optional task.

Each person clocks in and works as their own employee record. They can only have one active work session at a time, with no overlap with another period, and the database itself guarantees it, not just the code.

![The “My day” screen on a tablet: clock in, break and start a task](/wiki/mi-jornada-tablet.png)

## Rules

- To open a session on a work order you must be clocked in, not on a break and assigned to that order, and the task must be workable (approved or, if it needs no approval, with the order in the right status).
- Pausing a task closes the session; resuming opens another. Finishing the task closes the session and marks it as done.
- If you try to clock out or start a break with an active session, the application warns you and, if you confirm, closes that session at the same moment.
- Putting a work order on hold, or asking for a new approval, closes its open sessions with the matching reason.
- Every correction to attendance or a session is recorded in the audit, with who made it and why.

## Clocking in without a connection

If the network drops with **My day** open, you can still clock in: the arrival, break or departure is stored on that device with its time and sent by itself when the connection returns. Meanwhile the screen tells you so. Do not clear the browser’s data until then.

They must arrive within 12 hours; otherwise your manager adds them. The ones that arrive late appear in **Corrections on this day**, in Time tracking, with how long they took. Starting or finishing a task does need a connection.

## If someone forgot to clock out

Anyone still clocked in one hour after their shift ends (or ten hours after arriving, if they have no shift) gets a notification in the bell. If nothing has changed two hours later, whoever can correct time gets it too. The application never clocks anyone out. The two notifications are turned off separately in **Communications**, under **To the team**.

In **Time tracking**, the administrator or the workshop manager chooses the employee and the day:

- **Add attendance** creates the arrival, the departure and, if there was one, the break.
- **Add time** records time worked on a work order. It is also on the order itself, next to the tasks.

Both ask for a reason, which stays in the log of corrections. They cannot overlap another period of the same person nor end in the future.

**Export the month** downloads the whole team’s attendance for that month, with each day’s hours already worked out.

## Planning

The planning view (day and week, one column per employee) shows attendance and sessions without data of its own: it reads the same time tracking endpoints and refreshes itself every minute when you are looking at the current period. In the day view, hours with many short jobs take up more height so that all of them can be read, and anything left open on a past day shows in orange. Those hours do not count towards the total until it is closed, in either the day or the week view.

## Who sees what

Employees always see their own time. Seeing the whole workshop’s time (`time.viewAll`) and correcting it (`time.correct`) are permissions for the Administrator, Workshop manager and Administration (correcting, only Administrator and Workshop manager).

## Holidays, absences and closing days

Everyone requests their days off from **My day** and sees there whether they have been approved. In **Holidays**, whoever organises the shifts answers the requests (the screen says who they coincide with), records absences directly and marks the days the workshop is closed. The national holidays button adds the ones common to the whole of Spain: the regional and local ones are up to you.

The calendar and the planning warn about closing days and who is away. Reception sees who is missing, but not why. The application adds up the working days used; how many each person is entitled to depends on their contract.
