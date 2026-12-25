# Comunicaciones con el cliente

Avisos automáticos por email o WhatsApp cuando pasa algo que al cliente le interesa (factura emitida, presupuesto enviado, vehículo listo, cita confirmada), recordatorios antes de una fecha (la cita, la ITV y la próxima revisión) y comunicados puntuales que decides tú (marketing o un aviso general).

Para que salgan los de ITV y revisión, apunta esas fechas en la ficha del vehículo.

Todo esto vive en una sola pantalla, **Comunicaciones**. Arriba eliges a quién van:

- **A clientes:** lo que sale del taller, con cuatro pestañas: **Historial**, **Avisos**, **Plantillas** y **Comunicados**.
- **Al equipo:** los avisos de la campana, que solo ve tu equipo dentro de la aplicación.

Ya no hay una pantalla de Ajustes aparte para esto; si entras por el enlace antiguo (`/ajustes/comunicaciones`), te lleva aquí.

## Avisos al equipo

La lista dice qué avisos hay y quién recibe cada uno. Todos vienen encendidos, y el administrador puede **apagar** los que no quiera: ese aviso deja de llegar a todo el taller hasta que lo vuelva a encender. No cambia nada de lo que reciben los clientes.

## Facturas vencidas

El aviso **Factura vencida** recuerda por email un pago pendiente, los días que elijas después del vencimiento, con la factura adjunta. Viene **desactivado**: actívalo en la pestaña de avisos. Puedes tener varios, por ejemplo a los 3 y a los 15 días. No sale si la factura ya está cobrada o rectificada, y si hay un cobro parcial reclama solo lo que falta. Al activarlo no reclama facturas antiguas.

## Reglas y plantillas

Cada tipo de aviso tiene una o varias **reglas**: cuándo se dispara (al momento, un tiempo después del evento, un tiempo antes de la fecha, o manual), por qué canal se intenta primero y por cuál si el primero falla, y en qué franja horaria se puede enviar.

![Reglas de avisos: tipo, disparo, canal y franja horaria](/wiki/avisos-reglas.png)

Cada regla apunta a una **plantilla** editable, con variables como `{{cliente}}` o `{{matricula}}` que se rellenan solas; cada taller tiene plantillas por defecto en castellano, catalán e inglés, listas para usar y para editar.

![Editor de una plantilla, con su asunto, cuerpo y las variables disponibles](/wiki/avisos-plantilla.png)

## Preferencias y consentimiento del cliente

Desde la ficha del cliente se ve y se cambia qué canal prefiere y si ha dado su consentimiento para cada categoría de aviso (transaccional, marketing...). Sin ese consentimiento, un aviso de marketing no se envía.

![Preferencias de comunicación de un cliente](/wiki/cliente-comunicaciones.png)

## Historial

Cada envío queda registrado con su estado: programado, enviado, entregado, leído, fallido o descartado (y por qué, si se descarta: la regla estaba desactivada, faltaba consentimiento, el destino no era válido...).

![Historial de comunicaciones con su estado](/wiki/comunicaciones-historial.png)

## Conectar WhatsApp

WhatsApp necesita una cuenta de empresa en Meta. Mientras no esté conectado, sus avisos salen por el canal alternativo.

1. Quien administra el servidor configura las credenciales de Meta (ver el ADR 0015).
2. En **Plantillas**, copia el «Texto para dar de alta en Meta» de cada una y créala allí. Cuando Meta la apruebe, escribe su nombre en la plantilla.
3. En **Avisos**, pulsa **Conectar WhatsApp** y escribe el identificador del número.

## Comunicados

En la pestaña **Comunicados** mandas un aviso puntual a un grupo de clientes, sin que lo dispare ningún evento: por ejemplo, que el taller cierra unos días, o una promoción.

1. Elige la **categoría** (servicio o promoción: una promoción solo llega a quien ha dado su consentimiento para marketing), el **canal** (y uno alternativo, por si el principal falla) y cuándo se envía.
2. Elige a quién: **todos los clientes**, los que tienen una **OT abierta**, los que han venido en los **últimos meses** (tú eliges cuántos) o una **selección** tuya, cliente a cliente.
3. Escribe el asunto y el texto, con las mismas variables que una plantilla.

Al programarlo se calcula ya la lista de destinatarios y cada uno queda con su propio envío en el **Historial**; quien no tiene consentimiento o destino válido en ese canal queda descartado desde el principio. Mientras quede algo por enviar, puedes **anularlo**. Un comunicado por WhatsApp sale igualmente por email, porque WhatsApp solo deja iniciar una conversación con una plantilla aprobada, y un comunicado es texto libre.

![Formulario de un comunicado nuevo, con su texto y sus destinatarios](/wiki/comunicados.png)

## Qué falta

No hay todavía un botón de "enviar ahora" para las reglas manuales.
