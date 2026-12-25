# ADR 0008: VeriFactu, factura electrónica Facturae y firma del cliente

**Castellano** · [English](../en/adr/0008-verifactu-facturae-y-firma-del-cliente.md)

Estado: aceptada (diciembre de 2026). Todo funciona en local: no se envía nada a la AEAT ni a FACe, y nada de esto afirma cumplimiento normativo.

## Registro de facturación (VeriFactu)

- Al emitir una factura, en la misma transacción, se crea un `BillingRecord` de alta con los campos de la huella de la AEAT (especificaciones técnicas de la huella, v0.1.2): NIF del emisor, número, fecha dd-mm-aaaa, tipo, cuota total, importe total, huella anterior y fecha-hora con huso de generación. La huella es SHA-256 en hexadecimal mayúsculas de `campo=valor&...`; el test unitario usa los dos ejemplos oficiales.
- La cadena es por taller (`sequence` 1, 2, 3…). La emisión bloquea la fila del taller (`FOR UPDATE`) para ordenar emisiones simultáneas, y los índices únicos `(organizationId, sequence)` y `(organizationId, COALESCE(previousHash, ''))` impiden dos registros tras el mismo aunque falle el bloqueo. Un `CHECK` exige huella de 64 hex y que solo el primero no tenga anterior.
- El registro es inalterable por trigger (`immutable_row`, igual que la factura emitida; los tests usan `motorops.allow_purge`). `GET /verifactu/chain` recalcula todas las huellas y devuelve el primer registro que no cuadra; la web lo muestra en el listado de facturas.
- Tipo: `F1` con NIF del destinatario, `F2` sin él, `R4` para rectificativas (no se clasifica el motivo R1–R3).
- Emitir exige NIF del taller (409 si falta). Las facturas emitidas antes de esta versión no tienen registro: la cadena empieza en la primera emisión posterior.
- El PDF lleva el QR tributario (35 mm, corrección M) con "QR tributario:" encima y la leyenda VERI*FACTU. La URL apunta al cotejo de pruebas de la AEAT (`prewww2`) salvo que `VERIFACTU_QR_BASE` diga otra cosa.

Pendiente para un uso real: certificado del taller, envío del registro al servicio web de la AEAT y su respuesta (`submittedAt`), registros de anulación y de eventos, y la declaración responsable del software.

## Factura electrónica (Facturae 3.2.2)

`GET /invoices/:id/facturae` genera el XML de una factura emitida con los datos congelados al emitir (emisor, destinatario, líneas). Se valida en desarrollo contra el XSD oficial de facturae.gob.es (factura ordinaria y rectificativa, `InvoiceClass` OR con bloque `Corrective`). La dirección es texto libre: se extrae el código postal de 5 cifras y lo que sigue como población; sin él se pone `00000`.

Pendiente: firma XAdES con el certificado del taller (sin ella no tiene validez ante terceros) y envío a FACe para clientes de la Administración.

## Firma del cliente en tablet

- `WorkOrderSignature`: una de recepción (resguardo de depósito, mientras la OT no está cerrada) y una de entrega (acta, con la OT completada o entregada) por OT, con nombre, DNI opcional, km, daños, el texto de condiciones que vio el cliente y el PNG del trazo. Inalterable por trigger; las dos firmas las recoge quien puede abrir OT (`workOrders.create`).
- El km de recepción rellena `odometerIn` si estaba vacío, y cualquier km mayor actualiza el del vehículo.
- La API comprueba la cabecera PNG y el tamaño (100 B–300 KB, también `CHECK` en la base). El PDF del resguardo/acta se genera al pedirlo, con la imagen.
- Es firma manuscrita digitalizada, no firma electrónica avanzada (no hay biometría ni sellado de tiempo).
