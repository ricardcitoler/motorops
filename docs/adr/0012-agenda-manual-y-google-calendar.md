# ADR 0012: Eventos de la agenda y copia en Google Calendar

**Castellano** · [English](../en/adr/0012-agenda-manual-y-google-calendar.md)

Estado: propuesta (pendiente de revisión de Ricard)

## Contexto

La agenda solo tenía citas, y había que crearlas desde la ficha del vehículo. El taller necesita apuntar también lo que
no es una cita (reuniones, visitas, cierres) y que cada persona pueda ver la agenda en su propio Google Calendar.

## Decisión

- `CalendarEvent`: título, inicio, fin, lugar y descripción. La API recibe la duración en minutos y guarda el fin; al
  mover solo el inicio se conserva la duración. Un `CHECK` impide que acabe antes de empezar. Los eventos sí se solapan.
- La vinculación es **de cada usuario en cada taller** (`GoogleCalendarLink`), con OAuth y el permiso mínimo
  (`calendar.events`). El `state` va firmado con HMAC, atado al usuario y al taller, y caduca a los 10 minutos. El
  refresh token se guarda cifrado (AES-256-GCM, clave derivada de `GOOGLE_CLIENT_SECRET`): cambiar ese secreto obliga a
  volver a vincular.
- **Solo en un sentido**: del taller a Google. Lo que se cambie en Google no vuelve, y se pisa cuando el evento cambia aquí.
- Qué se copia se decide en dos niveles: por tipo en la vinculación (citas, eventos, mantenimientos) y uno a uno con
  `googleSync` en cada cita o evento.
- Copia `apps/worker` (`google-calendar.ts`) cada 30 segundos, de ayer a dentro de 90 días. No hay cola: compara lo que
  debería haber con lo apuntado en `GoogleCalendarItem` (huella del contenido) y solo llama a Google si algo cambia. El id
  del evento en Google es el nuestro sin guiones, así que repetir una escritura no lo duplica.
- A Google no salen ni el teléfono ni el email del cliente; sí su nombre, la matrícula y el motivo.
- Al desvincular, o si el usuario pierde el acceso al taller, el worker borra lo futuro, retira el permiso y elimina la fila.
- Sin `GOOGLE_CLIENT_ID` y `GOOGLE_CLIENT_SECRET` la pantalla dice que no está activado y no se llama a nada.

## Consecuencias

- Una aplicación de Google en estado «Testing» pierde el permiso a los 7 días y hay que volver a vincular. Para uso real
  hay que publicarla y pasar la verificación de Google.
- El nombre del cliente sale a un tercero: antes de usarlo con datos reales hay que valorarlo en protección de datos.
- La misma migración hace opcional la OT de la factura (`Invoice.workOrderId`) para las facturas hechas a mano, y quita el
  vehículo del texto por defecto del aviso de factura.
