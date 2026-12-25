# ADR 0007: Proveedores y pedidos de compra

**Castellano** · [English](../en/adr/0007-compras-y-proveedores.md)

Estado: aceptada (diciembre de 2026).

## Ciclo del pedido

Borrador → Enviado → Recibido en parte → Recibido. Se puede anular en borrador o enviado; en cuanto entra mercancía ya no, porque lo recibido es stock y no se deshace anulando (se corrige con un ajuste o una devolución, como el resto del inventario).

- Las líneas solo se añaden o quitan en borrador. "Añadir lo que está bajo mínimo" mete los recambios con disponible ≤ mínimo que se compran a ese proveedor (texto `Product.supplier` igual al nombre, sin distinguir mayúsculas) o no tienen proveedor, con cantidad hasta el doble del mínimo y el coste medio actual como coste propuesto.
- "Enviado" solo marca el pedido. No se manda ningún correo al proveedor: la outbox de emails existe y se puede usar más adelante.
- El número `PC-00001` es correlativo por taller (`Organization.purchaseOrderSeq`, incrementado en la transacción que crea el pedido). A diferencia de las facturas, un hueco no importa.

## Recepción

- Cada recepción lleva una `idempotencyKey` y una cantidad por línea. En una sola transacción: bloquea el pedido (`UPDATE ... WHERE status IN ('SENT','PARTIAL')`), suma lo recibido en cada línea, crea una entrada de stock por línea al coste del pedido (recalcula el coste medio, como cualquier entrada) y recalcula el estado.
- `StockMovement.purchaseOrderLineId` enlaza la entrada con su línea. La clave de idempotencia va en el primer movimiento: un reintento con la misma clave devuelve el estado actual sin duplicar stock. La web genera una clave nueva por cada entrega.
- Un `CHECK` (`received <= quantity`) impide recibir más de lo pedido; la API lo convierte en 409.

## Permisos

`purchases.view` (administración, jefe de taller y contabilidad) y `purchases.manage` (administración y jefe de taller). Recibir mercancía es `purchases.manage`, no `inventory.manage`, aunque mueva stock.

## Fuera de alcance por ahora

Devoluciones al proveedor y varias tarifas por proveedor y recambio. Los albaranes, las facturas de proveedor y los pedidos para una OT están en el ADR 0014.
