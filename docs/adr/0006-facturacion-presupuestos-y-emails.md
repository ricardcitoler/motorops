# 0006 · Presupuestos, facturas, cobros y emails

**Castellano** · [English](../en/adr/0006-facturacion-presupuestos-y-emails.md)

Estado: aceptada (fase 5). Los emails los amplía y sustituye la [0009](0009-avisos-a-clientes-plantillas-y-canales.md): `EmailDelivery` pasa a ser `MessageDelivery`, con plantillas, reglas y consentimientos.

## Decisiones

- **Aritmética exacta.** Los importes viajan como texto decimal y se calculan con `BigInt` en `packages/shared` (`lineNet`, `documentTotals`). El neto de línea se redondea a céntimos (mitad lejos de cero); el IVA se calcula por tipo sobre la suma de bases. La API y la web usan las mismas funciones.
- **Presupuestos versionados.** Cada presupuesto es una versión de la OT (`version` única por OT). Estados guardados: borrador, enviado, aceptado, rechazado; "caducado" se calcula con `validUntil`. Aceptar exige presupuesto enviado y vigente, guarda quién acepta, cómo y quién lo registra (CHECK en la base), rechaza las demás versiones abiertas y aprueba la OT si estaba pendiente.
- **Facturas.** Una por OT (índice parcial) y, como mucho, una rectificativa por factura. Se crean desde el último presupuesto aceptado o, si no hay, desde la OT. El número se asigna al emitir, en la misma transacción, con un `INSERT … ON CONFLICT DO UPDATE … RETURNING` sobre `InvoiceSeries` (serie por taller y año: `F2026`, `R2026`): sin huecos ni duplicados aunque se emita a la vez.
- **Inmutabilidad.** Al emitir se guardan instantáneas de emisor, receptor, líneas, totales y el PDF. Un trigger impide modificar o borrar una factura emitida y sus líneas; solo la limpieza de tests lo salta con `motorops.allow_purge`. Para corregir se crea una rectificativa con las líneas en negativo.
- **Cobros.** El estado de pago (pendiente, parcial, pagada) se calcula de los cobros. Cada cobro bloquea la factura (`FOR UPDATE`), no puede superar el saldo y lleva `idempotencyKey`.
- **Emails (outbox).** Emitir con envío crea un `EmailDelivery` en la misma transacción, con `dedupeKey` única (evento + destinatario). El worker lo encola en BullMQ cada 2 s (jobId por intento), reclama la fila (`SENDING`, `attempts + 1`), envía por SMTP y guarda el id del proveedor. Reintenta con backoff exponencial hasta 5 intentos; después queda `FAILED` con el error visible y se puede reintentar a mano.

## Riesgo residual

SMTP no es idempotente: si el worker cae después de que el servidor acepte el email y antes de marcarlo `SENT`, el reintento lo enviará otra vez. Se acepta (un email duplicado de una factura no cambia datos); la factura nunca se duplica.

## Pendiente

- Pantalla de ajustes fiscales del taller (hoy se ponen en base de datos o en el seed).
- Envío del presupuesto por email y aceptación por enlace del cliente.
- El PDF no pretende cumplir ningún requisito normativo (Verifactu, TicketBAI…).
