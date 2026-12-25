# Órdenes de trabajo

La orden de trabajo (OT) es el documento central del taller: nace de una cita o directamente en recepción, recoge el diagnóstico, las tareas, los recambios y termina en una factura.

![Página de una orden de trabajo, con sus tareas, recambios y botones de estado](/wiki/orden-de-trabajo.png)

## Recibir un vehículo

**Recibir vehículo**, en el inicio y en Órdenes, lo hace todo en un formulario. Empieza por la matrícula, o por el número de serie si es una máquina:

- Si ya ha venido, enseña de quién es y avisa si tiene otra orden abierta. Solo falta escribir por qué viene.
- Si es la primera vez, pide marca, modelo y cliente. El cliente se busca o se da de alta ahí mismo.

Al guardar se crea todo a la vez. Si algo falla, no queda nada a medias. Para cambiar el cliente de un vehículo que ya tiene uno, hazlo antes en la ficha del vehículo.

## El ciclo de vida

Una OT solo puede moverse por los pasos que define `WORK_ORDER_TRANSITIONS` (`packages/shared`): la API los aplica y la web solo pinta los botones que corresponden al estado y al rol de quien mira.

| De | A | Quién | Motivo |
| --- | --- | --- | --- |
| Borrador | Diagnóstico | Admin, Recepción, Jefe | |
| Diagnóstico | Pendiente de aprobación | Admin, Jefe | necesita al menos una tarea |
| Aprobada / En curso / En espera | Pendiente de aprobación | Admin, Jefe | sí (cambio de alcance) |
| Pendiente de aprobación | Aprobada | Admin, Recepción, Jefe | |
| Aprobada | En curso | Admin, Jefe | |
| En curso ↔ En espera | Admin, Jefe, Mecánico asignado | motivo obligatorio al poner en espera |
| En curso | Control de calidad | Admin, Jefe | todas las tareas terminadas |
| Control de calidad | En curso (reabrir) | Admin, Jefe | sí |
| Control de calidad | Completada | Admin, Jefe | todas las tareas terminadas |
| Completada | Entregada | Admin, Recepción | |
| Cualquiera salvo Entregada/Anulada | Anulada | Admin, Jefe | sí |

Cada cambio de estado queda registrado (quién, cuándo, de qué estado a cuál y el motivo si lo exige) y ese historial no se puede editar.

## Qué va para cuándo y quién lo lleva

Al abrir o editar una orden puedes poner su **fecha prometida**, la que le has dicho al cliente. Si pasa sin que esté completada, sale en rojo como **Retrasada**, y el filtro **Retrasadas** las reúne todas.

La lista enseña también el mecánico y el motivo de la espera, y se puede filtrar por mecánico o por las que están **Sin asignar**. Si puedes ver los tiempos del equipo, verás además quién está trabajando en cada una en ese momento.

Con **Tablero** ves las órdenes abiertas en columnas, una por estado, con las más urgentes arriba. Para cambiar una de estado, ábrela.

Las completadas se ven durante 7 días. Si pasado ese tiempo no se han entregado, dejan de ocupar sitio en la lista, el tablero y el inicio, y un aviso dice cuántas hay y te lleva a ellas. Al entregarlas desaparecen de lo abierto; siguen en **Todas** y al buscar.

## Tareas, asignaciones y recambios

- Cada tarea se cobra solo si está **aprobada**; eso es lo mismo que decide si se puede imputar tiempo a ella.
- El mecánico solo ve y trabaja las OT en las que está asignado.
- Los recambios se reservan en cualquier estado abierto; montarlos exige que la OT esté aprobada o en curso. Ver [Inventario](./inventario).

## Hoja de inspección

Desde la ficha de la orden, **Empezar inspección** abre una lista pensada para la tablet: neumáticos, frenos, niveles, luces, bajos y lo que quieras añadir. En cada punto se marca **Bien**, **Pronto** o **Urgente**, con una nota y fotos si hace falta. Se guarda solo.

Al pulsar **Terminar inspección**, el cliente la ve en el enlace de su presupuesto, con lo urgente arriba. Los puntos sin revisar no le salen. Se puede reabrir para corregirla, y mientras tanto el cliente no la ve. Cuando el cliente acepta un presupuesto con la inspección terminada, ya no se puede cambiar.

## Firma del cliente

En tablet, el taller recoge dos firmas por OT: una de recepción (resguardo de depósito) y una de entrega (acta, cuando la OT está completada o entregada), con nombre, DNI opcional, kilometraje, daños y el trazo. Es firma manuscrita digitalizada, no firma electrónica avanzada.

## Fotos y archivos

En la ficha de la orden, **Añadir fotos o PDF** deja hacer una foto con el móvil o la tableta, o elegir varias a la vez. Sirven para dejar constancia de un golpe a la entrada, de una pieza rota o de un informe. La ficha del vehículo las reúne todas, con la orden de la que viene cada una, y también admite archivos propios, como el permiso de circulación.

El mecánico añade fotos en sus órdenes. Las borra quien las subió, el jefe de taller o el administrador, y el borrado queda en Auditoría. Se admiten fotos y PDF de hasta 10 MB.
