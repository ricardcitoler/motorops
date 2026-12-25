# ADR 0073: Vacaciones, ausencias y festivos

**Castellano** · [English](../en/adr/0073-vacaciones-ausencias-y-festivos.md)

Estado: propuesta (pendiente de revisión de Ricard)

## Contexto

La aplicación no sabía quién iba a faltar ni qué días cierra el taller: la página de citas por internet ofrecía horas en
festivo y las vacaciones se llevaban aparte.

## Decisión

- `Holiday`: un día en que el taller cierra. Un cierre de varios días son varias filas. Los diez festivos comunes a toda
  España se añaden con un botón (`nationalHolidays`, Viernes Santo calculado); los autonómicos y locales, a mano.
- `Absence`: días naturales, los dos incluidos. Quien organiza los turnos (`shifts.manage`) la apunta ya aprobada; los demás
  la piden desde «Mi jornada» y esperan respuesta. PostgreSQL impide que se solapen dos del mismo trabajador (`EXCLUDE` con
  `daterange`), salvo las no aprobadas.
- El motivo solo lo ven esa persona y quien ve los tiempos de todos. A la recepción la API le dice quién falta, no por qué.
- Las citas por internet no ofrecen los días cerrados (`bookingDays`). La agenda y la planificación avisan de los cierres y de
  quién no está.
- Pedir y contestar deja un aviso en la campana (ADR 0072); aprobar, no aprobar, apuntar y quitar, un `AuditEvent`.

## Límites

- No calcula cuántos días le corresponden a cada uno: depende del contrato y del convenio. Solo suma los laborables gastados,
  de lunes a viernes.
- No impide dar cita a mano en un festivo ni con quien falta: avisa.
- Las ausencias no quitan horas a las citas por internet, que dependen de los elevadores.
- No es un registro horario ni acredita su cumplimiento.
