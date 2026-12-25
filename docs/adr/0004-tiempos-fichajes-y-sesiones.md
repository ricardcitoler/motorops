# ADR 0004: Turnos, fichajes y sesiones de trabajo

**Castellano** · [English](../en/adr/0004-tiempos-fichajes-y-sesiones.md)

Estado: aceptada (fase 3, diciembre de 2026).

## Presencia frente a tiempo imputado

- **Turno** (`Shift`): horario previsto con descanso planificado. Es planificación, así que se puede borrar.
- **Fichaje** (`Attendance` + `AttendanceBreak`): entrada, salida y descansos del trabajador. Es la presencia.
- **Sesión de trabajo** (`WorkSession`): tiempo real en una OT, con tarea opcional. Es el tiempo imputado.
- **Asignación**: dice quién puede trabajar en una OT. No registra tiempo.

En la pantalla Tiempos, la presencia neta son los fichajes menos los descansos, y el imputado es la suma de sesiones. Las dos se recortan al día del taller. Con el ejemplo de la spec (8 h de presencia y 7 h 30 min imputadas) da 93,75 %, y así lo deja el seed para el día anterior.

## Reglas

- Cada usuario ficha y trabaja como su propia ficha de trabajador (`Employee.membershipId`). Sin ficha activa no ficha (409).
- Para abrir una sesión hay que haber fichado, no estar en descanso, estar asignado a la OT (si no, 404) y que la tarea se pueda trabajar según `canWorkTask` de `packages/shared`. Es la misma regla que el cambio de estado de tareas: una tarea cobrable necesita aprobación.
- Pausar cierra la sesión y reanudar abre otra. "Terminar tarea" cierra la sesión y marca la tarea como terminada.
- Fichar la salida o empezar un descanso con una sesión activa responde 409 `ACTIVE_SESSION`. La web pregunta y repite con `confirm: true`, que cierra la sesión en el mismo instante.
- Estados de la OT:
  - Poner en espera o pedir nueva aprobación cierra las sesiones abiertas (motivo `WORK_ORDER_ON_HOLD` / `APPROVAL_REQUIRED`).
  - Pasar a control de calidad, completar o anular con sesiones abiertas responde 409.
- `costRateSnapshot` guarda el coste/hora del trabajador al empezar. Solo sale de la API para los roles con `employees.viewCost`.

## Integridad en PostgreSQL

- Una sesión activa por trabajador: índice único parcial `WHERE "endedAt" IS NULL`. Con dos "empezar" simultáneos uno gana y el otro recibe 409 (P2002), y hay test de esto.
- Sin solapes históricos: `EXCLUDE USING gist` sobre `tsrange(startedAt, COALESCE(endedAt, 'infinity'))` en sesiones y fichajes, y sobre `tsrange(startAt, endAt)` en turnos. Una corrección que pisaría otra sesión responde 409.
- Un fichaje abierto por trabajador y un descanso abierto por fichaje: índices parciales.
- Se permite duración 0 (`endedAt >= startedAt`): empezar y parar en el mismo milisegundo no es un error.

## Correcciones auditadas

`PATCH /work-sessions/:id` y `PATCH /attendance/:id` exigen `time.correct` (Admin y Jefe de taller; no Recepción ni Mecánico) y un motivo. Cada corrección escribe un `AuditEvent` con los valores anteriores y nuevos, el autor y el motivo. Corregir el fin de una sesión olvidada la cierra con motivo `CORRECTION`, y el fichaje corregido queda como `MANUAL`.

## Zona horaria

Los instantes se guardan en UTC y las duraciones son diferencias reales entre instantes, así que una sesión que cruza la medianoche o el cambio de hora conserva su duración. Los días se cortan en la zona del taller con `zonedToUtc`, y `overlapMs` reparte una sesión entre días. Hay tests unitarios del día de 25 h y del de 23 h.

## Pendiente

- Crear a mano una sesión o un fichaje olvidados por completo. Hoy solo se corrigen los existentes.
- Evidencias o fotos y notas de avance desde Mi jornada (necesitan almacenamiento de archivos).
- Informes de productividad por periodo (fase 6, dashboard).
