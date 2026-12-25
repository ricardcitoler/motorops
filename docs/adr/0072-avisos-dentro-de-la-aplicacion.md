# ADR 0072: Avisos dentro de la aplicación

**Castellano** · [English](../en/adr/0072-avisos-dentro-de-la-aplicacion.md)

Estado: propuesta (pendiente de revisión de Ricard)

## Contexto

Si un cliente aceptaba su presupuesto desde el enlace, nadie se enteraba hasta abrir la orden. Lo mismo con las citas
pedidas por internet, las piezas que llegan o un trabajo recién asignado.

## Decisión

- `StaffNotice`: una fila por destinatario, creada con `notifyStaff(tx, …)` en la transacción de lo que ha pasado. No es la
  cola de avisos a clientes (`MessageDelivery`): no sale del taller ni pide consentimiento.
- Quién recibe qué:

| Aviso | Lo recibe |
| --- | --- |
| El cliente acepta o rechaza desde su enlace | quien gestiona presupuestos |
| Cita pedida por internet | quien gestiona citas |
| Trabajo asignado | esa persona |
| Trabajo aprobado | los asignados |
| Llegan piezas para una orden | los asignados y quien gestiona órdenes |
| En espera o en control de calidad | quien gestiona órdenes |
| Terminado | quien entrega |
| Días libres pedidos, aprobados o no (ADR 0073) | quien organiza los turnos; quien los pidió |
| Salida sin fichar | esa persona y, dos horas después, quien corrige los tiempos |

- Quien lo hace no se avisa a sí mismo. La fila guarda la matrícula y el nombre; la frase la pone la web en el idioma de cada uno.
- La campana pregunta cada minuto con la pestaña a la vista y al volver a ella; lo nuevo sale además en la esquina.
- Se guardan 60 días.
- Cada tipo se apaga para todo el taller en Comunicaciones › Al equipo, separado de lo que va a clientes (`StaffNoticeMute`: una
  fila por tipo apagado). `notifyStaff` y el worker lo miran antes de crear nada. Permiso `notifications.manage`.
- Salida sin fichar (`apps/worker/src/clock-outs.ts`): una hora después del turno o, sin turno, diez desde la entrada
  (`CLOCK_OUT_GRACE`). Una vez por fichaje, con `dedupeKey`. No cierra el fichaje: la hora de salida la sabe una persona.

## Límites

- No hay avisos en el móvil con la aplicación cerrada: quien se fue sin fichar lo ve al volver a abrirla. Tampoco se apagan persona a persona.
- Hasta un minuto de retraso: una conexión abierta por persona no compensa para esto.
