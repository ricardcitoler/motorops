# Machinery fleet

Besides repairing vehicles, the workshop has machinery of its own (forklifts, pallet trucks, stackers, electric vehicles, attachments) that it rents out, sells or provides on contract hire or leasing. Do not confuse it with the [courtesy cars](./sustitucion): these are the workshop’s machines under a commercial contract, not cars lent to customers.

![Fleet list, with each machine’s status and where it is](/wiki/flota.png)

## Machines and contracts

Each machine has a unique fleet number, category, power source, capacity and hour meter, and its own status: available, on contract, to be checked, under maintenance, sold or retired. Contracts change that status (activating one sets it to “on contract”, selling sets it to “sold”); by hand it only moves between available, maintenance and retired.

A contract is for rental, sale, contract hire or leasing, with its own dates, amount per period (day, week, month, or a single one for a sale), deposit and, for leasing, residual value and finance company. It goes from draft to active and then to closed (or is cancelled from draft or active). PostgreSQL prevents the same machine from having two live contracts with overlapping dates.

## What is free

The **Availability** tab says whether each machine is free now or from which day, and how its next six weeks look. Enter some dates and only those free on all those days are left.

If a rental passes its date and has not been closed, it shows in red in Fleet and on the home screen, and that machine does not count as free until it is back.

## Handover and return

The contract’s record has two sheets, one for when the machine leaves and another for when it comes back:

1. Press **Check machine**, record the hours and mark each point as OK or damaged. **Mark the rest as OK** saves time if all is well.
2. Save and add photos.
3. **Get the customer to sign**. From then on neither the sheet nor the photos can be changed.

On return, each point reminds you how it was at handover and the record counts the new damage. When the contract is closed the machine is left **to be checked**: nobody can rent it out again until **Checked, make available** is pressed in its record or it is repaired.

![A rental contract’s record, with its handover, return and instalments](/wiki/flota-contrato.png)

## Job sheet

Each repair or service has its own page, with everything needed to work at the customer’s premises from a tablet:

1. Record the fault from the machine’s record. If it is rented out, the customer is filled in for you.
2. Add photos, who is doing it and the parts.
3. Press **Close** and write the work done and the minutes. That is when the parts leave the stockroom.
4. **Get the customer to sign**: they sign with their finger and the job sheet is kept as a PDF. After that it can no longer be changed.
5. **Create invoice**, if it is charged: it prepares a draft with labour and parts. Add the call-out in the draft.

## Servicing by date or by hours

When planning a service you can set a day, a number of hours of use or both: whichever comes first counts. With 50 hours to go it shows in orange in the fleet and on the home screen, and once passed, in red.

For the notice to be useful you have to keep reading the meter: **Record hours**, in the machine’s record. It is also updated when you close a job or record a return. The meter never goes down; if it has been replaced, correct it with **Edit**.

## Periodic inspection

In each machine’s record, and in that of customers’ forklifts too, **New inspection** opens a sheet with the points worth looking at: forks, chains, brakes, battery, hydraulics, plates… Leave unmarked whatever the machine does not have.

When you **finish** you choose whether it can work and when the next one is due. It is kept in the history with its PDF and no longer changes. If it cannot work and was available, it becomes **to be checked**; from the sheet, **Record the repair** copies the defects. Fifteen days before the next one, it shows on the home screen.

The points are based on guide NTP 715 from INSST, the Spanish occupational safety institute. It is an aid for the workshop: it does not replace the manufacturer’s instructions or prove compliance with any regulation.

## Who can do what

Almost every role can see the fleet and record its repairs, including mechanics, who do not see what was agreed in the contracts; managing the machines is for administration, reception and the workshop manager, and contracts are for administration, reception and sales. Only administration and those with access to costs see what a machine cost to buy.

## Invoicing the instalments

The contract’s record shows the instalments due for invoicing and the invoices already made. **Prepare invoice** creates a draft, which is reviewed and issued from Invoices; in the contract list, one button prepares all the pending ones at once.

- Months and weeks are invoiced in advance; a rental by days, at the end of the month or when it ends; a sale, once.
- If the contract has a finance company, it collects the instalments and they are not suggested.
- **Invoice instalments from** (when editing the contract) discards those before that day, in case they were charged some other way.
- The deposit and the purchase option are not invoiced automatically.

## What is missing

The contract document as a PDF with a signature.

*(No screenshot of this screen yet: one can be added later.)*
