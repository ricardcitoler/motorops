# ADR 0005: Inventario, movimientos de stock y reservas

**Castellano** · [English](../en/adr/0005-inventario-y-movimientos-de-stock.md)

Estado: aceptada (fase 4, diciembre de 2026).

## Movimientos como fuente de verdad

- `StockMovement` es un historial que solo crece. Cada movimiento lleva `onHandDelta` y `reservedDelta` con signo. Un trigger de PostgreSQL rechaza cualquier `UPDATE`, y los errores se compensan con movimientos nuevos (un ajuste o una devolución).
- `StockBalance` (físico, reservado, coste medio y versión) es el acumulado de los movimientos de cada producto. Se cambia solo con un `UPDATE ... SET onHand = onHand + Δ` atómico, en la misma transacción que crea el movimiento. La suma de los deltas reconstruye el saldo, y un test e2e lo comprueba.
- Disponible = físico − reservado. Un `CHECK` (`onHand >= 0`, `reserved >= 0`, `reserved <= onHand`) impide que sea negativo. Si la base lo rechaza, la API responde 409 "No hay stock disponible suficiente".
- El `UPDATE` del saldo bloquea la fila del producto hasta el final de la transacción. Así se serializan las operaciones concurrentes sobre un mismo producto sin bloqueos explícitos. Ejemplo con test: cinco reservas simultáneas de 6 unidades sobre 24 disponibles dan cuatro 201 y un 409.

| Movimiento | Físico | Reservado | Coste unitario |
| --- | --- | --- | --- |
| Entrada | + | | de compra; recalcula el coste medio ponderado |
| Ajuste (motivo obligatorio, `inventory.adjust`) | ± | | coste medio del momento |
| Reserva / liberación | | ± | |
| Consumo (montar) | − | − | coste medio del momento, guardado en el movimiento |
| Devolución (referencia al consumo) | + | | el del consumo original |

## Reglas de la OT

- **Reservas:** se reserva en cualquier estado abierto de la OT.
- **Montaje:** solo con la OT aprobada o en curso. Al montar se consume la reserva entera; si sobra material, se devuelve. Pasar la reserva de `ACTIVE` a su estado final es un `updateMany` condicionado, así que un doble clic da un 201 y un 409.
- **Devoluciones:** no superan lo consumido menos lo ya devuelto. El cálculo se hace tras bloquear el saldo, por lo que dos devoluciones simultáneas tampoco lo superan.
- **Cierre de la OT:**
  - Con reservas activas no pasa a control de calidad ni se completa (409).
  - Anularla libera sus reservas en la misma transacción del cambio de estado.
- **Coste de materiales de la OT:** suma de (consumido − devuelto) × coste del consumo. No usa el precio actual del catálogo. Solo lo ven los roles con `inventory.viewCost`.

## Idempotencia

Cada movimiento iniciado por el usuario lleva una `idempotencyKey`, única por taller (índice único).

- La web la genera al abrir un formulario o al pulsar un botón, y la repite si se reenvía la misma acción.
- Si la clave ya existe, la API no repite el movimiento y devuelve el estado actual.
- Si llegan dos peticiones simultáneas con la misma clave, una inserta y la otra choca con el índice; esa segunda se trata como repetición.
- Reutilizar una clave para otra operación responde 422.

Se descartó `@nestjs/idempotency`, que guarda respuestas HTTP en un almacén aparte. Aquí la clave vive en el propio movimiento y se comprueba en la misma transacción, que es lo que pide la spec ("no duplica movimientos aunque se repita la solicitud").

## Coste medio ponderado

`avg' = (físico × avg + q × coste) / (físico + q)` en cada entrada y devolución, calculado en el mismo `UPDATE`. Hay que validar el método de valoración antes de producción, como indica la spec.

## Pendiente

- Compras a proveedor (pedidos y albaranes). Hoy la entrada se registra a mano, con nota.
- Selector de productos con búsqueda en la OT. Hoy es un select con los 100 primeros productos activos.
- Montar una cantidad parcial de una reserva. Hoy se monta entera y lo que sobra se devuelve.
- Rentabilidad por OT: llega con la facturación (fase 5), que aporta los ingresos.
