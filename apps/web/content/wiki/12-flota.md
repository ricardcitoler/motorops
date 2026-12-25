# Flota de maquinaria

Aparte de reparar vehículos, el taller tiene maquinaria propia (carretillas elevadoras, transpaletas, apiladores, vehículos eléctricos, implementos) que alquila, vende o cede en renting o leasing a sus clientes. No hay que confundirla con los [vehículos de sustitución](./sustitucion): esto son máquinas del taller con contrato comercial, no coches de cortesía.

![Listado de la flota, con el estado de cada máquina y dónde está](/wiki/flota.png)

## Máquinas y contratos

Cada máquina tiene un número de flota único, categoría, energía, capacidad y horómetro, y su propio estado: disponible, en contrato, por revisar, en mantenimiento, vendida o retirada. Ese estado solo lo cambian los contratos (al activarse pasa a «en contrato», al venderse a «vendida»); a mano solo se mueve entre disponible, mantenimiento y retirada.

Un contrato es de alquiler, venta, renting o leasing, con sus propias fechas, importe por periodo (día, semana, mes, o único en una venta), fianza y, en el leasing, valor residual y entidad financiera. Pasa de borrador a activo y de ahí a cerrado (o se anula desde borrador o activo). PostgreSQL impide que la misma máquina tenga dos contratos vivos que se pisen en fechas.

## Qué hay libre

La pestaña **Disponibilidad** dice de cada máquina si está libre ahora o desde qué día, y cómo tiene las próximas seis semanas. Pon unas fechas y se queda solo con las que están libres todos esos días.

Si un alquiler pasa de su fecha y no se ha cerrado, sale en rojo en Flota y en el inicio, y esa máquina no cuenta como libre hasta que vuelva.

## Entrega y devolución

En la ficha del contrato hay dos hojas, una para cuando la máquina sale y otra para cuando vuelve:

1. Pulsa **Comprobar máquina**, apunta las horas y marca cada punto como correcto o dañado. **Marcar el resto correcto** ahorra tiempo si todo está bien.
2. Guarda y añade fotos.
3. **Que firme el cliente**. Desde ese momento ni la hoja ni las fotos se pueden cambiar.

En la devolución, cada punto recuerda cómo estaba al entregarla y la ficha cuenta los daños nuevos. Al cerrar el contrato la máquina queda **por revisar**: nadie puede volver a alquilarla hasta que se pulse **Revisada, dejar disponible** en su ficha o se repare.

![Ficha de un contrato de alquiler, con su entrega, su devolución y sus cuotas](/wiki/flota-contrato.png)

## Parte de trabajo

Cada reparación o mantenimiento tiene su página, con todo lo que hace falta para trabajar en casa del cliente desde una tablet:

1. Apunta la avería desde la ficha de la máquina. Si está alquilada, el cliente se rellena solo.
2. Añade fotos, quién lo hace y los recambios.
3. Pulsa **Cerrar** y escribe el trabajo hecho y los minutos. Ahí salen los recambios del almacén.
4. **Que firme el cliente**: firma con el dedo y el parte queda en PDF. Después ya no se puede cambiar.
5. **Crear factura**, si se cobra: prepara un borrador con la mano de obra y los recambios. El desplazamiento se añade en el borrador.

## Mantenimiento por fecha o por horas

Al planificar un mantenimiento se puede poner un día, unas horas de uso o las dos cosas: manda lo que llegue antes. Cuando faltan 50 horas sale en naranja en la flota y en el inicio, y al pasarse, en rojo.

Para que el aviso sirva hay que ir leyendo el contador: **Apuntar horas**, en la ficha de la máquina. También se actualiza solo al cerrar un trabajo o al anotar una devolución. El contador nunca baja; si se ha cambiado, corrígelo con **Editar**.

## Revisión periódica

En la ficha de cada máquina, y también en la de las carretillas de clientes, **Nueva revisión** abre una hoja con los puntos que conviene mirar: horquillas, cadenas, frenos, batería, hidráulico, placas… Lo que la máquina no lleve se deja sin marcar.

Al **terminar** eliges si puede trabajar y cuándo toca la siguiente. Queda en el historial con su PDF y ya no se cambia. Si no puede trabajar y estaba disponible, pasa a **por revisar**; desde la hoja, **Apuntar la reparación** copia los defectos. Quince días antes de la siguiente, sale en el inicio.

Los puntos se basan en la guía NTP 715 del INSST. Es una ayuda para el taller: no sustituye las instrucciones del fabricante ni acredita el cumplimiento de ninguna norma.

## Quién puede hacer qué

Ver la flota y apuntar sus reparaciones es para casi todos los roles, también el mecánico, que no ve lo pactado en los contratos; gestionar las máquinas es de administración, recepción y jefe de taller, y los contratos, de administración, recepción y comercial. El coste de adquisición de una máquina solo lo ven administración y quien tiene acceso al coste.

## Facturar las cuotas

La ficha del contrato enseña las cuotas que toca facturar y las facturas ya hechas. **Preparar factura** crea un borrador, que se revisa y se emite desde Facturas; en el listado de contratos, un botón prepara todas las pendientes a la vez.

- Mes y semana se facturan por adelantado; un alquiler por días, a mes vencido o al terminar; una venta, una sola vez.
- Si el contrato tiene entidad financiera, las cuotas las cobra ella y no se proponen.
- **Facturar cuotas desde** (al editar el contrato) descarta las anteriores a ese día, por si ya se cobraron de otra forma.
- La fianza y la opción de compra no se facturan solas.

## Qué falta

El documento del contrato en PDF con firma.

*(Pantalla sin captura todavía: puede añadirse más adelante.)*
