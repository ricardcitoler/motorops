# ADR 0014: Albaranes y facturas de proveedor, pedidos para la OT y cuotas de maquinaria

**Castellano** · [English](../en/adr/0014-albaranes-facturas-de-proveedor-y-cuotas.md)

Estado: propuesta (pendiente de revisión de Ricard)

## Contexto

Las compras acababan al recibir el pedido: no quedaba el albarán, ni qué factura del proveedor lo cobraba, ni qué había
por pagar. Un recambio pedido para una OT tampoco se enlazaba con ella. Y los contratos de maquinaria tenían importe y
periodo, pero nadie proponía facturar sus cuotas.

## Decisión

### Pedidos para una OT

- `PurchaseOrderLine.workOrderId` dice para qué OT es la línea. Desde la OT, «Pedir recambio» lo añade al último pedido en
  borrador del proveedor habitual del recambio, o abre uno. El mismo recambio puede ir para el almacén y para cada OT, una
  línea por destino (índice único con `NULLS NOT DISTINCT`).
- Al recibirlo queda **reservado para la OT** en la misma transacción. Si la OT ya está cerrada, se queda libre en el almacén.
- El estado de la OT no cambia solo: quien la lleva decide cuándo la pone en espera y cuándo la reanuda.

### Albaranes (`DeliveryNote`, `AC-00001`)

- **Sus líneas son las entradas de stock** (`StockMovement.deliveryNoteId`): no hay una segunda tabla que pueda
  descuadrarse. Por eso no se editan ni se borran; un error de cantidad se corrige regularizando el stock.
- Cada recepción de un pedido crea el suyo. Si el proveedor junta varios pedidos en un albarán, las recepciones con el
  mismo número se suman al mismo, salvo que ya esté facturado. La mercancía sin pedido se registra a mano.
- El número del proveedor no se repite dentro de ese proveedor.

### Facturas de proveedor y pagos

- `SupplierInvoice`: borrador → registrada. En borrador se le añaden albaranes (una línea por cada uno, al importe
  recibido) y otros conceptos, también en negativo. Un albarán está en una sola factura.
- La base, el IVA y la cuota se ajustan a lo que diga el papel; si la base no coincide con lo recibido, la ficha lo señala.
- Registrada ya no cambia y cuenta como pendiente de pago. Vence según el plazo del proveedor (30 días si no tiene). Se
  puede devolver a borrador mientras no tenga pagos.
- Los pagos son parciales e idempotentes, con la factura bloqueada, y un `CHECK` impide pagar más del total. **Solo se
  anotan**: la aplicación no mueve dinero.
- Permiso nuevo `payables.manage` (administración y administrador). El jefe de taller las ve, no las gestiona.

### Cuotas de los contratos

- No se guardan: `dueInstallments` (shared) las calcula con las fechas del contrato y lo ya facturado, y suman lo mismo que
  el total previsto. Mes y semana, por adelantado; alquiler por días, a mes vencido o al acabar; venta, una sola vez.
- Facturar una cuota crea una factura en **borrador** ligada al contrato y al periodo, que se revisa y se emite como las
  demás. Un índice único impide facturar dos veces el mismo periodo. Borrar el borrador la deja otra vez pendiente.
- Si el contrato tiene entidad financiera, las cuotas las cobra ella y no se proponen.
- `billingFrom` marca desde cuándo se factura aquí. Los contratos que ya estaban en marcha al instalar esta versión
  empiezan ese día, para no proponer cuotas que quizá se cobraron fuera.

## Consecuencias

- Las recepciones anteriores a esta versión no tienen albarán: no aparecen como pendientes de facturar.
- Quedan fuera las devoluciones al proveedor, las retenciones y el recargo de equivalencia, un abono suelto (va como
  línea en negativo en la siguiente factura), las remesas bancarias y emitir las cuotas sin que nadie las revise. Tampoco
  se facturan la fianza ni la opción de compra: se añaden a mano.
- La lista de cuotas pendientes recorre los contratos activos y cerrados en cada consulta: basta para cientos.
