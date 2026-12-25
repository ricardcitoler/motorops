# ADR 0008: VeriFactu, Facturae electronic invoice and customer signature

[Castellano](../../adr/0008-verifactu-facturae-y-firma-del-cliente.md) · **English**

Status: accepted (December 2026). Everything works locally: nothing is sent to the AEAT (the Spanish tax agency) or to FACe (the public administration's invoice portal), and none of this claims regulatory compliance.

## Billing record (VeriFactu)

- Issuing an invoice creates, in the same transaction, a registration `BillingRecord` with the fields of the AEAT hash (technical specification of the hash, v0.1.2): issuer's tax ID, number, date as dd-mm-yyyy, type, total tax, total amount, previous hash and generation date and time with its offset. The hash is SHA-256 in upper-case hexadecimal of `field=value&...`; the unit test uses the two official examples.
- The chain is per workshop (`sequence` 1, 2, 3…). Issuing locks the workshop's row (`FOR UPDATE`) to put simultaneous issues in order, and the unique indexes `(organizationId, sequence)` and `(organizationId, COALESCE(previousHash, ''))` prevent two records after the same one even if the lock fails. A `CHECK` requires a 64-hex hash and that only the first one has no predecessor.
- A trigger makes the record unalterable (`immutable_row`, like the issued invoice; tests use `motorops.allow_purge`). `GET /verifactu/chain` recalculates every hash and returns the first record that does not match; the web app shows it in the invoice list.
- Type: `F1` with the recipient's tax ID, `F2` without it, `R4` for corrective invoices (the reason R1–R3 is not classified).
- Issuing requires the workshop's tax ID (409 if missing). Invoices issued before this version have no record: the chain starts with the first one issued afterwards.
- The PDF carries the tax QR code (35 mm, M correction) with "QR tributario:" above it and the VERI*FACTU legend. The URL points to the AEAT's test verification service (`prewww2`) unless `VERIFACTU_QR_BASE` says otherwise.

Pending for real use: the workshop's certificate, sending the record to the AEAT web service and its response (`submittedAt`), cancellation and event records, and the software's responsible declaration.

## Electronic invoice (Facturae 3.2.2)

`GET /invoices/:id/facturae` generates the XML of an issued invoice with the data frozen on issuing (issuer, recipient, lines). It is validated in development against the official XSD of facturae.gob.es (ordinary and corrective invoice, `InvoiceClass` OR with a `Corrective` block). The address is free text: the 5-digit postcode is extracted, and what follows is taken as the town; without one, `00000` is used.

Pending: XAdES signature with the workshop's certificate (without it, it has no validity before third parties) and sending to FACe for public administration customers.

## Customer signature on a tablet

- `WorkOrderSignature`: one on drop-off (deposit receipt, while the work order is not closed) and one on delivery (certificate, with the work order completed or delivered) per work order, with name, optional ID number, km, damage, the text of the conditions the customer saw and the PNG of the stroke. A trigger makes it unalterable; both signatures are collected by whoever can open work orders (`workOrders.create`).
- The drop-off km fills in `odometerIn` if it was empty, and any higher km updates the vehicle's.
- The API checks the PNG header and the size (100 B–300 KB, also a `CHECK` in the database). The PDF of the receipt/certificate is generated on request, with the image.
- It is a digitized handwritten signature, not an advanced electronic signature (there is no biometrics or time stamping).
