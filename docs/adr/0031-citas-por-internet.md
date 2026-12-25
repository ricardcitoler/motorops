# ADR 0031: Citas por internet

**Castellano** · [English](../en/adr/0031-citas-por-internet.md)

Estado: propuesta (pendiente de revisión de Ricard)

## Contexto

El cliente solo podía pedir hora llamando o en el mostrador. La agenda ya sabe qué elevadores están ocupados (ADR 0015).

## Decisión

- Página pública `/cita/<dirección del taller>`, apagada hasta que un administrador la activa en Ajustes
  (`BookingSettings`: horario, duración, antelación y hasta cuántos días vista).
- Lo que envía el cliente es una `BookingRequest`, no una cita: ni crea clientes ni vehículos hasta que alguien con
  `appointments.manage` la confirma en la agenda. Confirmar crea lo que falte y la cita en una transacción, y sale el
  aviso de cita confirmada de siempre. Rechazar manda un email (`BOOKING_REJECTED`) con el mensaje de recepción.
- Una hora está libre si queda algún elevador en uso (`bookingDays`, en `packages/shared`). Las citas sin elevador y las
  solicitudes pendientes descuentan uno cualquiera. Al pedirla se vuelve a comprobar con la fila de ajustes bloqueada, así
  que dos personas a la vez no se llevan el último hueco.

## Seguridad de la página

- El taller sale de la dirección, nunca del cuerpo. Una dirección inexistente y una página apagada dan el mismo 404.
- Solo se enseñan las horas libres: ni cuántos elevadores hay ni quién ocupa el resto. La respuesta es la misma si la
  matrícula, el email o el teléfono ya se conocen; ese aviso solo lo ve recepción.
- Un vehículo con dueño conserva el suyo aunque otra persona escriba su matrícula. La cita, y su aviso, van a nombre del
  dueño registrado, y recepción lo ve antes de confirmar.
- Contra el abuso: 8 solicitudes por hora e IP, campo trampa para robots, un máximo de 100 pendientes por taller y ningún
  email hasta que una persona contesta, para que no sirva para escribir a terceros.

## Límites

- No ofrece los días de cierre del taller (ADR 0073); las vacaciones de una persona no quitan horas.
- Todos los días tienen el mismo horario, y los días son de lunes a viernes, a sábado o a domingo.
- Quien use muchas conexiones distintas puede ocupar huecos con solicitudes falsas hasta el máximo. Si pasa, el siguiente
  paso es confirmar el email antes de reservar la hora.
