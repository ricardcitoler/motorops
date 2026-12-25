# ADR 0015: Enlace del presupuesto, recordatorios, WhatsApp y agenda semanal

**Castellano** · [English](../en/adr/0015-enlace-del-presupuesto-recordatorios-whatsapp-y-agenda-semanal.md)

Estado: propuesta (pendiente de revisión de Ricard)

## Contexto

El cliente aceptaba el presupuesto por teléfono o en el mostrador y alguien del taller lo apuntaba. No había avisos
antes de una fecha (cita, ITV, revisión), WhatsApp estaba preparado pero sin emisor, y la agenda solo se veía por días,
sin saber en qué elevador ni con quién va cada cita.

## Decisión

### Presupuesto por enlace

- Al enviar un presupuesto se crea `Quote.publicToken` (32 bytes aleatorios) y el aviso lleva `quoteUrl`
  (`/presupuesto/<token>`). Quien tiene el enlace ve ese presupuesto y decide; no hace falta cuenta.
- `GET/POST /public/quotes/:token` son `@Public()` y con límite de peticiones. El taller sale del presupuesto al que
  apunta el token. La respuesta no lleva ids, notas internas ni quién lo preparó.
- Solo decide sobre un presupuesto enviado, vigente, que sea la última versión y con la OT ni anulada ni entregada. Se
  comprueba en el mismo `UPDATE`, así que dos clics a la vez dan una sola aceptación.
- La decisión sigue el mismo camino que la del taller (aprueba la OT, sustituye las otras versiones, `AuditEvent`), pero
  con actor nulo y la IP en la auditoría. Por eso `AuditEvent.actorUserId` y `WorkOrderTransition.actorUserId` admiten
  null: la interfaz lo pinta como «El cliente, desde su enlace».
- El enlace solo lo da la API a quien tiene `quotes.manage`. En el historial de avisos y en la vista previa de
  plantillas, que ven más roles, va sin el código (`hideQuoteToken`).

### Recordatorios

- Tipos `APPOINTMENT_REMINDER`, `ITV_DUE` y `SERVICE_DUE`, con disparo `BEFORE` y la antelación en `offsetMinutes`. Las
  fechas son `Vehicle.itvDueDate` y `Vehicle.nextServiceDate` (días de calendario, a mano).
- Los planifica el worker (`reminders.ts`) al arrancar y cada 5 minutos: busca lo que entra en plazo y crea el
  `MessageDelivery`. La clave (`reminderKey`) lleva la fecha recordada: repetir la búsqueda no duplica el aviso, y si la
  fecha cambia, el aviso viejo se descarta al ir a enviarlo y se crea otro.
- Con varias reglas del mismo tipo (30 y 7 días), una fecha anotada tarde recibe solo la que le toca.

### WhatsApp

- Emisor de la Cloud API de Meta en el worker. Fuera de una conversación abierta Meta solo admite plantillas aprobadas,
  así que cada plantilla nuestra guarda el nombre de la suya (`waTemplateName`) y sus variables viajan como parámetros
  con nombre (`customerName` → `customer_name`).
- Está conectado si el servidor tiene `WHATSAPP_TOKEN` y el taller su `whatsappPhoneNumberId`. Si falta algo, incluido
  el nombre de la plantilla, sale por el canal de respaldo, como hasta ahora.
- `POST /webhooks/whatsapp` recibe entregado, leído y fallido, con la firma HMAC de Meta sobre el cuerpo original. Los
  cambios solo avanzan: uno repetido o atrasado no pisa al posterior. Sin secretos en el `.env`, la ruta da 404.

### Agenda semanal

- `Lift` (elevadores) y `Appointment.liftId/employeeId`, opcionales. Un `EXCLUDE` impide dos citas vivas a la vez en el
  mismo elevador. El mecánico sí puede solaparse: es una previsión, no un fichaje.
- `/agenda?vista=semana&por=elevador|mecanico`. `GET /agenda-employees` da solo código y nombre, porque recepción
  reparte citas pero no ve la ficha de los trabajadores.

## Para activar WhatsApp

1. Cuenta de empresa de Meta con WhatsApp Business y un número dado de alta.
2. En el `.env`: `WHATSAPP_TOKEN` (permanente), `WHATSAPP_APP_SECRET` y `WHATSAPP_VERIFY_TOKEN` (un texto inventado).
3. En Meta, el webhook a `https://<dominio>/api/v1/webhooks/whatsapp`, suscrito a `messages`.
4. Dar de alta allí cada plantilla (la pantalla de Plantillas da el texto con las variables como las pide Meta) y, ya
   aprobada, poner su nombre en la nuestra.
5. En Comunicaciones › Avisos, «Conectar WhatsApp» con el identificador del número.

## Consecuencias y límites

- No se ha probado contra Meta: faltan la cuenta y las credenciales. Está probado con respuestas simuladas.
- El token de Meta es del servidor y el número, de cada taller. El número es único, pero no se comprueba que sea del
  taller que lo escribe: con más de un taller real en el mismo servidor, el alta la debe hacer quien lo administra.
- Los comunicados son texto libre, que Meta no admite para iniciar conversación: siguen saliendo por email.
- Un mensaje que Meta acepta y luego no entrega queda en error; no se reintenta por email.
- El enlace es una llave: quien lo recibe reenviado puede decidir. Deja de servir para decidir al caducar, al decidirse
  o al enviar otra versión, pero sigue enseñando el presupuesto.
- El taller no recibe aviso cuando el cliente decide: lo ve en la OT y en el presupuesto.
- Esto no es una firma electrónica: guarda el nombre escrito, la fecha y la IP.
