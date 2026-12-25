# Customers and vehicles

Each customer’s record gathers their vehicles, and each vehicle’s record its work order history.

## The customer’s record

It has a tab for each thing: **Details** (with their vehicles), **Work orders**, **Invoices**, **Machines and contracts** and **Communications**. Each person sees only the ones their role allows.

At the top, in Details and in Invoices, it says how much they owe and how much of that is overdue. A draft does not count, and neither does an invoice cancelled by a corrective one already issued: lists show it as “Corrected”. If the customer had already paid it, refunding the money is handled separately.

## Importing from another program

In Customers, Vehicles, Suppliers and Inventory, the **Import** button loads a list from a CSV file. It is best to follow this order: customers, then vehicles and machines; and separately, suppliers, then parts. That way each vehicle finds its customer and each part its supplier.

1. In Excel, save the sheet as **CSV UTF-8**. The first row holds the column names. You can also start from the empty template.
2. Review which column matches each piece of data.
3. Press **Check**. It tells you how many new records there are, which already existed and which rows have a problem. Nothing has been saved yet.
4. Press **Import**.

What is already in the workshop is not changed. If you correct the file, you can upload the whole of it again and only what is missing is added. Records are recognised by plate or VIN for a vehicle, by brand and serial number for a machine, by reference for a part, and by tax ID or name for a customer or supplier.

The stock of new parts enters the stockroom with its movement. Prices exclude VAT and are rounded to cents.

## Vehicle without a customer

A vehicle can exist **without a customer**: for example, one that reaches the workshop before its owner has been added, or one of your own. The list marks it as “No customer” and its record says so. While it has no customer:

- You cannot create an appointment or a work order for it (the API rejects it).
- Give it an owner from “Edit vehicle” or from the customer’s record, with “Link existing vehicle”.

## Adding things quickly

Both the vehicle list and the work order list let you add what is missing without leaving the screen: a new vehicle with its customer, or a new work order by choosing the vehicle.

## Deleting

Customers, vehicles, parts, suppliers and employees can be deleted from their record, but **only if nothing uses them yet** (no work order, purchase order, stock movement…). If something does, the deletion is rejected with a clear notice instead of leaving orphaned data.

## Customers’ machines

A customer’s forklift or other machine is added with **New machine**, in Vehicles, or with **Add machine** in the customer’s record. It is identified by its **serial number**; the plate is only needed if it is driven on the road. Instead of kilometres you record its **hours of use**.

From then on you work as with a car: appointment, work order, quote, inspection, signature and invoice. The workshop’s own machines, the ones you rent out or sell, are kept apart, in Fleet.
