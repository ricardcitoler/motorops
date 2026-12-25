# ADR 0066: Devoluciones a proveedor

**Castellano** · [English](../en/adr/0066-devoluciones-a-proveedor.md)

Estado: aceptada (bloque 2 de las mejoras de diciembre, 25/12/2026).

## Decisión

- Una devolución es otro `DeliveryNote` (`returnOfId`, código `DV-`, misma numeración) con movimientos `SUPPLIER_RETURN` en negativo.
  Así el listado, la exportación, «sin facturar» y añadirlo a la factura del proveedor sirven sin nada propio: allí resta.
- Se hace desde el albarán de entrada: cada movimiento apunta a la entrada que devuelve (`referenceId`), sale a su coste de compra y
  nunca suma más de lo que llegó. Un `CHECK` exige albarán, entrada y cantidad negativa.
- El coste medio se recalcula quitando lo devuelto al coste al que entró. Si parte de esas piezas ya salió al coste medio y el
  resultado fuera negativo, el coste medio no cambia.
- Solo se devuelve lo disponible: lo reservado para una OT se libera antes.
- Las compras de la analítica restan lo devuelto en la fecha de la devolución.

## Consecuencias

La devolución no reabre el pedido: la pieza de cambio entra con un albarán nuevo. Lo recibido antes de que hubiera albaranes
(ADR 0014) se saca con un ajuste. El documento no se envía por email; se descarga. Un abono suelto sigue sin registrarse solo.
