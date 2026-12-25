# ADR 0070: Fecha prometida, mecánico y tablero de órdenes

**Castellano** · [English](../en/adr/0070-fecha-prometida-y-tablero.md)

Estado: propuesta (pendiente de revisión de Ricard)

## Contexto

La lista de órdenes no decía para cuándo estaba prometido cada vehículo, quién lo llevaba ni por qué estaba parado.

## Decisión

- `WorkOrder.promisedAt` es opcional: lo que se le ha dicho al cliente. Una orden está **retrasada** si esa hora ha pasado
  y no está completada, entregada ni anulada. Lo calcula la API (`late`), no se guarda.
- El resumen de la orden lleva también el motivo de la espera, los asignados y quién tiene el reloj en marcha. Esto último
  solo para quien puede ver los tiempos de los demás (`time.viewAll`).
- El tablero agrupa las abiertas por estado, primero las de fecha más próxima. Las tarjetas no se arrastran: cada cambio de
  estado tiene sus reglas (motivo, tareas terminadas, aprobación) y se hace en la ficha.
- Una orden completada sigue entre las abiertas 7 días (`FINISHED_SHOWN_DAYS`). Después, si nadie la ha entregado, sale del
  tablero, de la lista y de las entregas de hoy, y en su lugar se dice cuántas hay, con un enlace para verlas
  (`/ordenes?estado=sin-entregar`): esconderlas del todo sería olvidar un vehículo que sigue en el taller. Al buscar sale todo.

## Límites

- El tablero enseña hasta 100 órdenes abiertas y avisa si hay más.
- La fecha prometida no se propone sola a partir de la carga del taller, ni se avisa al cliente si cambia.
