# Compras

Gestiona proveedores y pedidos de recambios, desde que se piden hasta que entran al almacén.

## El ciclo del pedido

**Borrador → Enviado → Recibido en parte → Recibido.**

- **Enviar por email** manda el pedido al proveedor con su PDF y lo deja como enviado. El email sale de la ficha del proveedor y el mensaje se puede cambiar antes de enviarlo. La página del pedido dice a quién se mandó y si salió; si algo falla, **Volver a enviar por email**.
- El PDF lleva referencias, cantidades y costes. Las notas y las OT del pedido no se envían. **Ver PDF** lo enseña antes de mandarlo.
- Si lo pides por teléfono o en la web del proveedor, usa **Marcar como enviado sin email**.
- Si anulas un pedido ya enviado, avisa tú al proveedor: la aplicación no lo hace.
- Las líneas del pedido solo se añaden o quitan mientras está en borrador.
- "Añadir lo que está bajo mínimo" mete automáticamente los recambios de ese proveedor (o sin proveedor asignado) cuyo disponible esté por debajo de su mínimo, con una cantidad propuesta y el coste medio actual.
- Se puede anular en borrador o enviado. En cuanto entra la primera mercancía, ya no se anula: lo recibido ya es stock, y un error se corrige como cualquier otro, con un ajuste o una devolución.
- Cada recepción es una transacción: suma lo recibido (sin poder superar lo pedido), crea las entradas de stock correspondientes y es idempotente, así que repetir la petición no duplica la entrada.

## Recambios pedidos para una OT

En la OT, **Pedir recambio** lo añade al pedido en borrador de su proveedor habitual (o abre uno nuevo). La OT enseña lo que tiene pedido y cuándo llega. Al recibirlo, queda reservado para ella: solo hay que montarlo. Si la OT se cerró antes, se queda libre en el almacén.

## Albaranes

- **Escanear lo que llega** cuenta con la cámara: pone las cantidades a cero y cada lectura suma una unidad a su línea. Para contar otra pieza igual, aparta el código un momento y vuelve a enseñarlo. No pasa de lo pedido y avisa si un código no es del pedido. Las cantidades se pueden corregir a mano antes de registrar.
- Al recibir un pedido se apunta el número y la fecha del albarán del proveedor, y queda registrado en la pestaña **Albaranes**.
- Si el proveedor junta varios pedidos en un albarán, recibe cada pedido con el mismo número: se suman al mismo albarán.
- La mercancía que llega sin pedido se registra con **Nuevo albarán**, con sus recambios, cantidades y costes. Entra en el almacén al guardarlo.
- Las líneas de un albarán ya son existencias, así que no se editan: un error se corrige regularizando el stock del recambio.

## Devolver al proveedor

En la ficha del albarán con el que llegó la mercancía, **Devolver al proveedor** pide cuánto se devuelve de cada recambio y el motivo. Al guardar, sale del almacén y se crea la devolución (**DV-…**), que aparece entre los albaranes en negativo y «Sin abonar».

- **Documento de la devolución** es el PDF que acompaña a la mercancía.
- No se puede devolver más de lo que llegó con ese albarán, ni piezas que ya se han montado, vendido o están reservadas para una OT. Si están reservadas, libéralas antes en la OT.
- Cuando el proveedor la abone, añade la devolución a su factura recibida: resta de lo que hay que pagar. Si te abona aparte, espera a su siguiente factura, porque una factura no se puede registrar en negativo.
- Si el proveedor manda otra pieza a cambio, regístrala con **Nuevo albarán**. Si no acepta la devolución, haz lo mismo con las piezas que vuelven.

## Facturas recibidas y pagos

1. **Nueva factura recibida**, con el número, la fecha y el proveedor. El vencimiento sale del plazo de pago del proveedor.
2. Añade los albaranes que factura. Si el importe no coincide con lo recibido, la línea lo avisa. Portes, descuentos y abonos se añaden como otro concepto.
3. **Registrar factura**: queda pendiente de pago y ya no se cambia (se puede devolver a borrador si no tiene pagos).
4. **Anotar pago**, entero o en partes. Solo lo anota: el pago se hace en el banco.

La pestaña **Facturas recibidas** resume lo pendiente, lo vencido y los albaranes que nadie ha facturado todavía. Las gestionan administración y el administrador; el jefe de taller las consulta.

## Pendiente (no implementado)

Varias tarifas por proveedor y recambio, y remesas de pago.
