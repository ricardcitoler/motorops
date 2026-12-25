# Work orders

The work order is the workshop’s central document: it starts from an appointment or directly at reception, collects the diagnosis, tasks and parts, and ends in an invoice.

![A work order’s page, with its tasks, parts and status buttons](/wiki/orden-de-trabajo.png)

## Receiving a vehicle

**Receive vehicle**, on the home screen and in Work orders, does everything in one form. Start with the number plate, or the serial number if it is a machine:

- If it has been here before, it shows whose it is and warns you if it has another open work order. You only have to write why it is here.
- If it is the first time, it asks for the make, model and customer. Search for the customer or add them right there.

Saving creates everything at once. If something fails, nothing is left half done. To change the customer of a vehicle that already has one, do it first in the vehicle’s record.

## The life cycle

A work order can only move through the steps set by `WORK_ORDER_TRANSITIONS` (`packages/shared`): the API enforces them and the web app only shows the buttons that match the status and the role of whoever is looking.

| From | To | Who | Condition |
| --- | --- | --- | --- |
| Draft | Diagnosis | Admin, Reception, Manager | |
| Diagnosis | Awaiting approval | Admin, Manager | needs at least one task |
| Approved / In progress / On hold | Awaiting approval | Admin, Manager | a reason (change of scope) |
| Awaiting approval | Approved | Admin, Reception, Manager | |
| Approved | In progress | Admin, Manager | |
| In progress | On hold, and back | Admin, Manager, assigned mechanic | a reason when putting it on hold |
| In progress | Quality control | Admin, Manager | every task finished |
| Quality control | In progress (reopen) | Admin, Manager | a reason |
| Quality control | Completed | Admin, Manager | every task finished |
| Completed | Delivered | Admin, Reception | |
| Any except Delivered/Cancelled | Cancelled | Admin, Manager | a reason |

Every status change is recorded (who, when, from which status to which and, if required, why) and that history cannot be edited.

## What is due when, and who has it

When you open or edit a work order you can set its **promised date**, the one you gave the customer. If it goes by without the work being completed, the order shows in red as **Late**, and the **Late** filter gathers them all.

The list also shows the mechanic and the reason for any wait, and you can filter by mechanic or by those that are **Unassigned**. If you can see the team’s time, you will also see who is working on each one at that moment.

**Board** shows the open work orders in columns, one per status, with the most urgent at the top. To change the status of one, open it.

Completed orders stay visible for 7 days. If they have not been delivered by then, they stop taking up room in the list, the board and the home screen, and a notice says how many there are and takes you to them. Once delivered they leave the open ones; you still find them under **All** and by searching.

## Tasks, assignments and parts

- A task is charged only if it is **approved**; the same thing decides whether time can be booked to it.
- Mechanics only see and work on the orders they are assigned to.
- Parts can be reserved while the order is open; fitting them requires the order to be approved or in progress. See [Inventory](./inventario).

## Inspection sheet

On the work order, **Start inspection** opens a list designed for a tablet: tyres, brakes, levels, lights, underbody and whatever you want to add. Mark each point as **Good**, **Soon** or **Urgent**, with a note and photos if needed. It saves by itself.

When you press **Finish inspection**, the customer sees it in the link to their quote, with the urgent points first. Points you did not check are not shown. You can reopen it to correct it, and meanwhile the customer cannot see it. Once the customer accepts a quote with the inspection finished, it can no longer be changed.

## Customer signature

On a tablet, the workshop collects two signatures per work order: one at drop-off (the receipt) and one on delivery (the handover certificate, once the order is completed or delivered), with name, optional ID number, mileage, damage and the signature itself. It is a digitised handwritten signature, not an advanced electronic signature.

## Photos and files

On the work order, **Add photos or PDFs** lets you take a photo with a phone or tablet, or choose several at once. Use them to record a dent on arrival, a broken part or a report. The vehicle’s record gathers them all, with the order each came from, and also takes files of its own, such as the registration document.

Mechanics add photos to their own orders. They can be deleted by whoever uploaded them, the workshop manager or the administrator, and the deletion is recorded in the Audit. Photos and PDFs of up to 10 MB are accepted.
