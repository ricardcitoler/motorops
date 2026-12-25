# Quotes and invoicing

## Quotes

Each quote is a numbered version of the work order (draft, sent, accepted or rejected; “expired” is worked out from its validity date). Accepting it requires it to be sent and still valid, records who accepts it and how, rejects the order’s other open versions and, if the order was awaiting approval, approves it.

With the quote ready you have two buttons:

- **Send to the customer** sends it by email (or WhatsApp, if you have it connected). Before confirming you see which address it goes to, and afterwards the screen says whether it went out. **Send again** sends it once more.
- **Mark as sent by hand** sends nothing. Use it if you give it on paper, over the phone or by copying the link.

Both lock the lines and start the validity period. If it cannot be sent (there is no email, the customer does not want notices or the notice is turned off), the screen says why and you can only mark it by hand.

The customer can also decide on their own. The message they receive has their own link: they open it on their phone, without an account, and accept it with their name or reject it with a reason. You can copy that link from the quote’s screen to send it yourself. They can only answer the latest version and while it has not expired; after that they can still view it for 90 days, and then the link stops opening. When they decide, whoever manages quotes is notified in the bell, and it is recorded in the quote and in the work order.

The jobs you repeat most are kept in **Job templates**, with their tasks, minutes and parts. The workshop manager or the administrator prepares them. On the work order, **Add job template** creates the tasks, reserves the parts available and adds everything to the draft quote. If something is not in the stockroom it is quoted anyway, and the quote’s screen tells you what is missing.

![A quote’s screen with its lines and totals](/wiki/presupuesto.png)

## Invoices

One invoice per work order (and at most one corrective invoice per invoice). It is created from the latest accepted quote or, if there is none, from the work order itself. The number is assigned on issue, with one series per workshop and year (`F2026`, `R2026`) that never leaves gaps or repeats, even if two are issued at once from different places.

![Issued invoice, with the VAT breakdown, the payments and the VeriFactu record](/wiki/factura.png)

![The invoice’s PDF, with the tax QR code](/wiki/factura-pdf.png)

Once issued, the invoice (and its lines) are **immutable**: neither the API nor anyone with access to the database can change them. To correct something you issue a corrective invoice, with the lines as negatives.

## VeriFactu

Issuing also creates, in the same operation, a billing record in the format required by the technical specification of the AEAT, the Spanish tax agency: the issuer’s tax ID, number, date, amounts, the SHA-256 fingerprint of that record and the fingerprint of the previous one, chained per workshop. If any link in that chain does not match, it can be checked and would show in the invoice list.

**Important:** none of this is sent to the AEAT; it is the structure and the calculation of the fingerprint, designed so as not to claim a compliance that has not been certified. This is also why two databases that have each issued invoices separately cannot be “merged” afterwards: each workshop’s chain of fingerprints has to be a single sequence, without forks. More detail in [Deployment, database and backups](./despliegue).

## Payments and emails

The payment status (unpaid, partly paid, paid) is worked out from the payments recorded, which cannot exceed the outstanding balance. Emailing the invoice goes through a queue with retries: if the mail server fails it tries again automatically and, if it runs out of attempts, it stays visible as failed so you can retry by hand.

## Signature and electronic invoice

The customer’s drop-off and delivery signatures on a tablet are tied to the work order (see [Work orders](./ordenes-de-trabajo)). Each invoice can also be exported as Facturae 3.2.2 (XML, the Spanish e-invoice format), although without the workshop’s electronic signature for now.

## Uninvoiced work

In **Invoices**, the **Uninvoiced work** tab gathers the finished or delivered work orders that still have no invoice or draft. It starts with the oldest, says whether the customer has already taken the vehicle and works out what the invoice would come to: the latest accepted quote or, if there is none, the order’s tasks and parts.

From each row’s menu, **Prepare invoice** creates the draft. If it should not be charged (a warranty, a check-over), **Do not charge** asks for the reason and takes it off the list. It is also on the work order, is stored in the audit and can be undone with the **Not charged** filter.

## Manual invoices

To charge for something without a work order (a counter sale, for example), press **New invoice** in the invoice list and choose the customer. A draft is created: add its lines, correct them from their **⋯** menu and issue it when it is ready. Once issued it can no longer be changed, only corrected with another invoice.

### Selling parts from the stockroom

In that draft, **Add part** finds the part (with the camera too) and copies its price, which you can change afterwards. The line says “Leaves the stockroom”: it is taken out of stock when you **issue** the invoice. While it is a draft nothing is set aside, and if there is not enough left on issue, the application says which part is short and does not issue it.

**Add line** is for everything else. What you type there by hand is not taken out of stock, even if you choose the “Part” type.

If you correct the invoice, you are asked whether the parts go back to the stockroom. Say no when you are only correcting a price or a detail. In the corrective draft you can change it part by part from its **⋯** menu. They go back when it is issued and at the same cost they left with.

Invoices for a work order do not move the stockroom: their parts already left when they were fitted. Manual invoices from before this change are not touched either; if any sold parts, correct the stock with an adjustment from the part’s record.

## Quarterly file for the accountant

In **Invoices**, the **For the accountant** button downloads a single Excel file with the quarter you choose. It suggests the last finished one and has four sheets:

- **Summary**: net amount and VAT by rate, issued and received, and payments by method.
- **Invoices issued**, with corrective invoices as negatives and the invoice they correct.
- **Supplier invoices**, with the VAT as it appears on the supplier’s.
- **Payments** received in the quarter, including those for earlier invoices.

Each invoice takes one row per VAT rate, so the columns can be added up. Drafts are left out; if any supplier invoice is still a draft, the summary says so. Anyone who cannot see purchasing downloads the file without the supplier sheet.

It is a list for the accountant to work with, not a tax form or an official ledger.
