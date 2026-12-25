# ADR 0003: Orden de trabajo, aprobación y agenda básica

**Castellano** · [English](../en/adr/0003-orden-de-trabajo-y-agenda.md)

Estado: aceptada (fase 2, diciembre de 2026).

## Máquina de estados

La tabla `WORK_ORDER_TRANSITIONS` de `packages/shared` es la única fuente: la API la aplica y la web solo la usa para pintar botones. Cada transición declara los estados de origen, el destino, los roles que pueden hacerla y si exige motivo.

| Transición | Roles | Motivo |
| --- | --- | --- |
| Borrador → Diagnóstico | Admin, Recepción, Jefe | |
| Diagnóstico → Pendiente de aprobación | Admin, Jefe | (necesita al menos una tarea) |
| Aprobada / En curso / En espera → Pendiente de aprobación | Admin, Jefe | Sí (cambio de alcance) |
| Pendiente de aprobación → Aprobada | Admin, Recepción, Jefe | Nota opcional |
| Aprobada → En curso | Admin, Jefe | |
| En curso ↔ En espera | Admin, Jefe, Mecánico asignado | Motivo de espera obligatorio |
| En curso → Control de calidad | Admin, Jefe | (todas las tareas terminadas) |
| Control de calidad → En curso (reabrir) | Admin, Jefe | Sí |
| Control de calidad → Completada | Admin, Jefe | (todas las tareas terminadas) |
| Completada → Entregada | Admin, Recepción | |
| Cualquiera salvo Entregada/Anulada → Anulada | Admin, Jefe | Sí |

- Cada transición inserta una fila en `WorkOrderTransition` (actor, instante, estado anterior y nuevo, motivo). Ese historial no se edita.
- El cambio de estado es un `UPDATE ... WHERE status = <estado leído>`: si otro usuario lo cambió antes, responde 409 en vez de pisarlo.
- `closedAt` solo existe en Entregada/Anulada y `holdReason` solo en En espera: lo garantizan CHECK en la base.

## Aprobación por tarea

La aprobación queda registrada a nivel de tarea (`WorkTask.approvedAt`). Al registrar la aprobación de la OT se sellan todas las tareas cobrables pendientes.

- Una tarea **cobrable** solo se trabaja con la OT En curso y la tarea aprobada.
- Una tarea **no cobrable** (diagnóstico) se puede trabajar ya en Diagnóstico.
- Añadir una tarea cobrable después de aprobar, o cambiar su descripción o si se cobra, la deja sin aprobar: hay que pedir nueva aprobación. Lo hecho hasta entonces se conserva.

El presupuesto versionado (qué versión aceptó el cliente) llega en la fase 5 y colgará de esta misma transición.

## Mecánico

El mecánico solo ve las OT en las que tiene una asignación (`Assignment`, a la OT o a una tarea) a través de su ficha de trabajador vinculada a su usuario. Para él, una OT ajena responde 404. Solo puede cambiar el estado de las tareas y poner o quitar la espera.

## Numeración

`Organization.workOrderSeq` se incrementa en la misma transacción que crea la OT. El `UPDATE` bloquea la fila del taller, así que dos altas simultáneas reciben números distintos. Además existe un índice único `(organizationId, number)`. El número se muestra como `OT-00001`.

## Agenda básica

- Una cita guarda el vehículo y el titular en ese momento.
- Dos citas **programadas** del mismo vehículo no se solapan: restricción de exclusión `EXCLUDE USING gist` (extensión `btree_gist`) sobre `tsrange(startAt, endAt)`. La violación (23P01) responde 409.
- Recepcionar una cita abre la OT y marca la cita como recepcionada en la misma transacción.
- Los instantes se guardan en UTC. La web convierte la hora local del taller (`Organization.timezone`) con `zonedToUtc` de `packages/shared`, que respeta los cambios de hora.

## Pendiente para fases siguientes

- Fase 3: las sesiones de trabajo abiertas impedirán completar la OT y se pausarán al ponerla en espera (marcado con `ponytail:` en el servicio).
- Anular con stock reservado o con factura emitida (fases 4 y 5).
- Agenda por elevador o por trabajador y vista semanal (evolución).
