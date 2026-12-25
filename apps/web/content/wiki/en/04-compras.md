# Purchasing

Manage suppliers and orders for parts, from asking for them until they reach the stockroom.

## The purchase order cycle

**Draft → Sent → Partly received → Received.**

- **Send by email** sends the order to the supplier with its PDF and leaves it as sent. The email address comes from the supplier’s record and you can change the message before sending. The order’s page says who it was sent to and whether it went out; if something fails, **Send by email again**.
- The PDF has references, quantities and costs. The order’s notes and work orders are not sent. **View PDF** shows it before you send it.
- If you order by phone or on the supplier’s website, use **Mark as sent without email**.
- If you cancel an order already sent, tell the supplier yourself: the application does not.
- Lines can only be added or removed while the order is a draft.
- “Add what is below minimum” automatically adds that supplier’s parts (or those with no supplier) whose available stock is below their minimum, with a suggested quantity and the current average cost.
- You can cancel it as a draft or once sent. As soon as the first goods arrive it can no longer be cancelled: what was received is already stock, and a mistake is corrected like any other, with an adjustment or a return.
- Each receipt is one transaction: it adds up what was received (never more than was ordered), creates the matching stock entries and is idempotent, so repeating the request does not duplicate the entry.

## Parts ordered for a work order

In the work order, **Order part** adds it to the draft order of its usual supplier (or opens a new one). The work order shows what it has on order and when it arrives. On receipt it is reserved for that work order: you only have to fit it. If the work order was closed before, the part stays free in the stockroom.

## Delivery notes

- **Scan what arrives** counts with the camera: it sets the quantities to zero and each reading adds one unit to its line. To count another identical part, move the code away for a moment and show it again. It never goes over what was ordered and warns you if a code is not in the order. You can correct the quantities by hand before recording.
- When receiving an order, enter the number and date of the supplier’s delivery note, and it is recorded in the **Delivery notes** tab.
- If the supplier combines several orders in one delivery note, receive each order with the same number: they are added to the same note.
- Goods that arrive without an order are recorded with **New delivery note**, with their parts, quantities and costs. They enter the stockroom when you save it.
- The lines of a delivery note are already stock, so they are not edited: correct a mistake by adjusting the part’s stock.

## Returning to the supplier

On the delivery note the goods came with, **Return to supplier** asks how much of each part is going back and why. When you save, it leaves the stockroom and the return is created (**DV-…**), which appears among the delivery notes as a negative and “Not credited”.

- **Return document** is the PDF that goes with the goods.
- You cannot return more than arrived with that delivery note, nor parts already fitted, sold or reserved for a work order. If they are reserved, release them first in the work order.
- When the supplier credits it, add the return to their invoice: it is subtracted from what you have to pay. If they credit it separately, wait for their next invoice, because an invoice cannot be posted as a negative.
- If the supplier sends another part in exchange, record it with **New delivery note**. If they do not accept the return, do the same with the parts that come back.

## Supplier invoices and payments

1. **New supplier invoice**, with the number, date and supplier. The due date comes from the supplier’s payment terms.
2. Add the delivery notes it covers. If the amount does not match what was received, the line warns you. Carriage, discounts and credits are added as another item.
3. **Post invoice**: it is then awaiting payment and can no longer be changed (you can return it to draft if it has no payments).
4. **Record payment**, in full or in parts. It only records it: you make the payment at the bank.

The **Supplier invoices** tab sums up what is outstanding, what is overdue and the delivery notes nobody has invoiced yet. Administration and the administrator manage them; the workshop manager can look at them.

## Not done yet

Several prices per supplier and part, and payment batches.
