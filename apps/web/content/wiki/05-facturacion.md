# Presupuestos y facturación

## Presupuestos

Cada presupuesto es una versión numerada de la OT (borrador, enviado, aceptado o rechazado; "caducado" se calcula solo a partir de su fecha de validez). Aceptarlo exige que esté enviado y vigente, guarda quién lo acepta y cómo, rechaza las demás versiones abiertas de esa OT y, si la OT estaba pendiente, la aprueba.

Con el presupuesto listo tienes dos botones:

- **Enviar al cliente** se lo manda por email (o por WhatsApp, si lo tienes conectado). Antes de confirmar ves a qué dirección va, y después la pantalla dice si ha salido. **Volver a enviar** se lo manda otra vez.
- **Marcar como enviado a mano** no manda nada. Sirve si se lo das en papel, por teléfono o copiando el enlace.

Los dos cierran las líneas y ponen en marcha la validez. Si no se le puede enviar (no tiene email, no quiere avisos o el aviso está apagado), la pantalla dice por qué y solo queda marcarlo a mano.

El cliente también puede decidir por su cuenta. El mensaje que recibe lleva un enlace propio: lo abre en el móvil, sin cuenta, y lo acepta con su nombre o lo rechaza con un motivo. Desde la pantalla del presupuesto puedes copiar ese enlace para mandárselo tú. Solo puede contestar a la última versión y mientras no caduque; después lo puede seguir viendo durante 90 días, y pasado ese tiempo el enlace deja de abrirse. Cuando decide, el aviso sale en la campana de quien gestiona presupuestos, y queda en el presupuesto y en la orden.

Los trabajos que más repites se guardan en **Trabajos predefinidos**, con sus tareas, sus minutos y sus recambios. Los prepara el jefe de taller o el administrador. En la ficha de la orden, **Añadir trabajo predefinido** crea las tareas, reserva los recambios que haya y lo suma todo al presupuesto en borrador. Si algo no está en el almacén, se presupuesta igual y la pantalla del presupuesto avisa de lo que falta.

![Pantalla de un presupuesto con sus líneas y totales](/wiki/presupuesto.png)

## Facturas

Una factura por OT (como mucho una rectificativa por factura). Se crea desde el último presupuesto aceptado o, si no hay, desde la propia OT. El número se asigna al emitir, con una serie por taller y año (`F2026`, `R2026`) que nunca deja huecos ni se duplica aunque se emita a la vez desde dos sitios.

![Factura emitida, con el desglose de IVA, los cobros y el registro VeriFactu](/wiki/factura.png)

![El PDF de la factura, con el QR tributario](/wiki/factura-pdf.png)

Una vez emitida, la factura (y sus líneas) son **inmutables**: ni la API ni nadie con acceso a la base puede cambiarlas. Para corregir algo se emite una rectificativa, con las líneas en negativo.

## VeriFactu

Al emitir, en la misma operación se crea también un registro de facturación con el formato que exige la especificación técnica de la AEAT: NIF del emisor, número, fecha, importes, huella SHA-256 de ese registro y huella del registro anterior, encadenados por taller. Si algún eslabón de esa cadena no cuadra, se puede comprobar y se vería en el listado de facturas.

**Importante:** nada de esto se envía a la AEAT; es la estructura y el cálculo de la huella, pensados para no afirmar un cumplimiento que no se ha certificado. Esto también es la razón por la que no se puede "fusionar" después dos bases de datos con facturas emitidas en cada una por separado: la cadena de huellas de cada taller tiene que ser una única secuencia, sin bifurcaciones. Más detalle en [Despliegue, base de datos y copias de seguridad](./despliegue).

## Cobros y emails

El estado de pago (pendiente, parcial, pagada) se calcula de los cobros registrados, que no pueden superar el saldo pendiente. El envío de la factura por email pasa por una cola con reintentos: si falla el servidor de correo, se reintenta automáticamente y, si agota los intentos, queda visible como fallido para reintentarlo a mano.

## Firma y factura electrónica

La firma de recepción y de entrega del cliente en tablet quedan ligadas a la OT (ver [Órdenes de trabajo](./ordenes-de-trabajo)). También se puede exportar cada factura como Facturae 3.2.2 (XML), aunque sin firma electrónica del taller todavía.

## Trabajos sin facturar

En **Facturas**, la pestaña **Trabajos sin facturar** reúne las órdenes terminadas o entregadas que aún no tienen factura ni borrador. Empieza por la más antigua, dice si el cliente ya se ha llevado el vehículo y calcula lo que saldría en la factura: el último presupuesto aceptado o, si no hay, las tareas y los recambios de la orden.

Desde el menú de cada fila, **Preparar factura** crea el borrador. Si no hay que cobrarla (una garantía, un repaso), **No se cobra** pide el motivo y la saca de la lista. Está también en la ficha de la orden, se guarda en la auditoría y se puede deshacer con el filtro **No se cobran**.

## Facturas a mano

Para cobrar algo sin orden de trabajo (una venta de mostrador, por ejemplo), pulsa **Nueva factura** en el listado de facturas y elige el cliente. Se crea un borrador: añade sus líneas, corrígelas desde su menú **⋯** y emítela cuando esté lista. Una vez emitida ya no se cambia; solo se rectifica.

### Vender recambios del almacén

En ese borrador, **Añadir recambio** busca la pieza (también con la cámara) y copia su precio, que puedes cambiar después. La línea dice «Sale del almacén»: al **emitir** la factura se descuenta de las existencias. Mientras es un borrador no se aparta nada, y si al emitir ya no queda bastante, la aplicación dice qué pieza falta y no la emite.

**Añadir línea** sirve para lo demás. Lo que escribas ahí a mano no se descuenta, aunque elijas el tipo «Recambio».

Si rectificas la factura, se pregunta si las piezas vuelven al almacén. Di que no cuando solo corriges un precio o un dato. En el borrador de la rectificativa puedes cambiarlo pieza a pieza desde su menú **⋯**. Vuelven al emitirla y con el mismo coste con el que salieron.

Las facturas de una orden de trabajo no mueven el almacén: sus piezas ya salieron al montarlas en la orden. Las facturas a mano anteriores a este cambio tampoco se tocan; si alguna vendió piezas, corrige las existencias con un ajuste desde la ficha del recambio.

## Archivo del trimestre para la gestoría

En **Facturas**, el botón **Para la gestoría** descarga un solo Excel con el trimestre que elijas. Propone el último terminado y tiene cuatro hojas:

- **Resumen**: base e IVA por tipo de lo emitido y de lo recibido, y los cobros por forma de pago.
- **Facturas emitidas**, con las rectificativas en negativo y la factura que corrigen.
- **Facturas recibidas**, con el IVA tal como viene en la del proveedor.
- **Cobros** hechos en el trimestre, también los de facturas anteriores.

Cada factura ocupa una fila por tipo de IVA, para poder sumar las columnas. Los borradores no salen; si queda alguna factura recibida en borrador, el resumen lo dice. Quien no puede ver compras descarga el archivo sin la hoja de recibidas.

Es un listado para que la gestoría trabaje, no un modelo ni un libro oficial.
