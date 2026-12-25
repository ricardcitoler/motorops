# ADR 0060: Venta de recambios en facturas sin orden de trabajo

**Castellano** · [English](../en/adr/0060-venta-de-recambios-en-facturas-sin-ot.md)

Estado: aceptada (bloque 2 de las mejoras de diciembre, 25/12/2026).

## Contexto

En una factura hecha a mano, una pieza era texto libre: se vendía y seguía en el almacén.

## Decisión

- **La pieza se elige del almacén** (`POST /invoices/:id/parts`) y la línea guarda su `productId`. Una línea escrita a mano no
  mueve existencias: sirve para piezas por encargo o servicios.
- **Se descuenta al emitir**, en la misma transacción que da el número: un `CONSUME` por producto con `invoiceId`. El borrador
  no reserva nada. Si no hay disponible, 409 con la pieza que falta y sin gastar número.
- **Solo facturas sin OT.** En una OT la pieza ya salió al montarla, así que su factura no mueve el almacén ni admite piezas
  por esta vía. La condición es `Invoice.workOrderId`, no el origen de cada línea.
- **Rectificar no devuelve por defecto.** Un abono puede ser solo un error de precio. Al rectificar se pregunta y
  `DocumentLine.returnsToStock` lo guarda por línea; al emitirla se crea un `RETURN` que apunta al consumo original, a su coste y
  sin pasar de lo vendido. Hay como mucho una rectificativa por factura, así que ese es el único límite que hace falta.
- **Sin efecto hacia atrás.** Las facturas ya emitidas no tienen `productId` en líneas a mano; las existencias no se recalculan.

## Consecuencias

Las ventas cuentan en «Recambios usados» de la analítica, que lee `CONSUME` y `RETURN`. Al borrar datos de prueba, los movimientos
de stock van antes que las facturas.
