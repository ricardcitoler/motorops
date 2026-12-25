# ADR 0061: Enviar el pedido al proveedor por email

**Castellano** · [English](../en/adr/0061-pedido-al-proveedor-por-email.md)

Estado: aceptada (bloque 2 de las mejoras de diciembre, 25/12/2026).

## Contexto

«Enviar» solo cambiaba el estado del pedido: había que mandarlo aparte, a mano.

## Decisión

- **`POST /purchase-orders/:id/email`** (permiso `purchases.manage`) genera el PDF, lo guarda en `PurchaseOrder.pdf`, deja un
  `MessageDelivery` de tipo `PURCHASE_ORDER` y, si el pedido era un borrador, lo pasa a enviado. Todo en una transacción y con
  el pedido bloqueado, así que el PDF lleva las líneas con las que queda enviado. Lo manda el worker, como los demás avisos.
- **No es un aviso a clientes**: no tiene regla, plantilla ni consentimiento. Destino y texto los escribe quien lo envía.
- **«Marcar como enviado sin email» sigue estando**, para lo que se pide por teléfono o en la web del proveedor.
- **Se puede volver a mandar** mientras quede mercancía por recibir. La clave de idempotencia evita que una doble pulsación mande
  dos. Si el pedido se anula antes de que salga el email, el worker no lo envía.
- **El PDF no lleva las notas ni las OT**, que son del taller. Lleva la referencia del fabricante o, si falta, el SKU.

## Consecuencias

Anular un pedido ya enviado no avisa al proveedor: hay que decírselo. `PurchaseOrder.pdf` se omite (`omit`) en toda consulta que no
lo necesite.
