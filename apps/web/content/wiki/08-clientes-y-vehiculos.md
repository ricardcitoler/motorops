# Clientes y vehículos

La ficha de cada cliente reúne sus vehículos, y la de cada vehículo su historial de órdenes de trabajo.

## La ficha del cliente

Tiene una pestaña para cada cosa: **Datos** (con sus vehículos), **Órdenes**, **Facturas**, **Máquinas y contratos** y **Comunicaciones**. Cada persona ve solo las que permite su rol.

Arriba, en Datos y en Facturas, dice cuánto debe y qué parte tiene el plazo vencido. Un borrador no cuenta, y una factura anulada con su rectificativa ya emitida tampoco: en los listados sale como «Rectificada». Si el cliente ya la había pagado, la devolución del dinero se lleva aparte.

## Importar desde otro programa

En Clientes, Vehículos, Proveedores e Inventario, el botón **Importar** carga un listado desde un archivo CSV. Conviene hacerlo en este orden: clientes, vehículos y máquinas; y por otro lado proveedores y recambios. Así cada vehículo encuentra a su cliente y cada recambio a su proveedor.

1. En Excel, guarda la hoja como **CSV UTF-8**. La primera fila lleva los nombres de las columnas. También puedes empezar con la plantilla vacía.
2. Revisa qué columna corresponde a cada dato.
3. Pulsa **Comprobar**. Te dice cuántos registros nuevos hay, cuáles ya estaban y qué filas tienen un problema. Todavía no se ha guardado nada.
4. Pulsa **Importar**.

Lo que ya está en el taller no se cambia. Si corriges el archivo, puedes subirlo entero otra vez y solo se añade lo que falta. Se reconoce por la matrícula o el bastidor en un vehículo, por la marca y el número de serie en una máquina, por la referencia en un recambio y por el NIF o el nombre en un cliente o un proveedor.

Las existencias de los recambios nuevos entran en el almacén con su movimiento. Los precios van sin IVA y se redondean a céntimos.

## Vehículo sin cliente

Un vehículo puede existir **sin cliente asignado**: por ejemplo, uno que llega al taller antes de dar de alta a su dueño, o uno de la propia flota. El listado lo marca como «Sin cliente» y su ficha lo avisa. Mientras no tenga cliente:

- No se le puede crear una cita ni una orden de trabajo (la API lo rechaza).
- Se le asigna un dueño desde «Editar vehículo» o desde la ficha del cliente, con «Vincular vehículo existente».

## Alta rápida

Tanto la lista de vehículos como la de órdenes de trabajo permiten dar de alta lo que falta sin salir de la pantalla: un vehículo nuevo con su cliente, o una OT nueva eligiendo el vehículo.

## Borrar

Clientes, vehículos, recambios, proveedores y trabajadores se pueden borrar desde su ficha, pero **solo si nada los usa todavía** (ninguna OT, pedido, movimiento de stock...). Si algo los usa, el borrado se rechaza con un aviso claro en vez de dejar datos huérfanos.

## Máquinas de clientes

Una carretilla u otra máquina de un cliente se da de alta con **Nueva máquina**, en Vehículos, o con **Añadir máquina** en la ficha del cliente. Se identifica por su **número de serie**; la matrícula solo hace falta si circula por la calle. En vez de kilómetros se apuntan sus **horas de uso**.

A partir de ahí se trabaja igual que con un coche: cita, orden, presupuesto, inspección, firma y factura. Las máquinas del propio taller, las que alquilas o vendes, van aparte, en Flota.
