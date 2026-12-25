# Inventario

El inventario guarda recambios con un stock físico y un stock reservado por separado. Disponible es físico menos reservado, y la base de datos impide que sea negativo.

![Listado de inventario con stock bajo marcado](/wiki/inventario.png)

## Los movimientos son la fuente de verdad

Cada cambio de stock crea un `StockMovement`, que no se puede modificar ni borrar después (lo impide un disparador de la base de datos). El saldo (`StockBalance`) es la suma de esos movimientos, y una comprobación automática verifica que cuadra.

| Movimiento | Físico | Reservado | Coste |
| --- | --- | --- | --- |
| Entrada (compra) | sube | | recalcula el coste medio ponderado |
| Ajuste (con motivo) | sube o baja | | el coste medio del momento |
| Reserva / liberación | | sube o baja | |
| Consumo (montar en una OT) | baja | baja | el coste medio del momento, guardado en el movimiento |
| Consumo (venta en una factura sin OT) | baja | | el coste medio del momento |
| Devolución | sube | | el mismo coste del consumo que devuelve |

## En la orden de trabajo

- Se puede reservar un recambio en cualquier estado abierto de la OT.
- Montarlo (consumir la reserva) exige que la OT esté aprobada o en curso; si sobra cantidad, se devuelve.
- Las devoluciones nunca superan lo consumido menos lo ya devuelto.

## Leer el código de barras con la cámara

El botón **Escanear** abre la cámara del móvil, la tableta o el portátil:

- En la ficha del recambio, guarda su **código de barras**. Es lo primero: solo se reconoce un recambio que ya lo tiene.
- Al elegir un recambio (en una OT, un pedido o un albarán), lo elige sin escribir.
- Al recibir un pedido, cuenta lo que llega (ver [Compras](./compras)).

Si la cámara no se puede usar, **Hacer una foto** lee el código de una foto. El navegador solo da la cámara en una dirección que empiece por `https`; quien administra la instalación tiene los pasos en la página de despliegue.

## Qué impide un error aquí

Una petición repetida (por ejemplo, un doble clic al reservar) no duplica el movimiento: lleva una clave de idempotencia. Y una reserva que dejaría el disponible en negativo se rechaza con un error claro, no se acepta silenciosamente.

Ver también [Compras](./compras), que es como entra mercancía nueva al inventario.
