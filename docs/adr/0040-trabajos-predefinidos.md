# ADR 0040: trabajos predefinidos

**Castellano** · [English](../en/adr/0040-trabajos-predefinidos.md)

Fecha: 2026-12-25. Estado: aceptada.

## Contexto

Un taller repite los mismos trabajos (aceite, frenos, revisión) y cada presupuesto se montaba tarea a tarea y recambio a recambio.

## Decisión

- **`JobTemplate` con sus tareas (minutos) y sus recambios (cantidad).** No guarda precios: salen de la tarifa por hora y del precio de venta de hoy, con las mismas funciones que el presupuesto (`laborLine`, `partLine`).
- **Al añadirlo a una OT se copia todo en una transacción** (`POST /work-orders/:id/job-templates`): crea las tareas, reserva los recambios disponibles y suma las líneas al borrador, o abre una versión nueva si el último presupuesto ya se envió. Cambiar o borrar el trabajo no toca lo ya presupuestado.
- **Un mismo trabajo no se añade dos veces a una OT** mientras queden tareas suyas (`WorkTask.jobTemplateId`, con la OT bloqueada). Ese campo es informativo y no tiene clave ajena, para poder borrar el trabajo.
- **Lo que no hay en el almacén se presupuesta igual.** Se reserva solo si está la cantidad entera, `QuoteDto.missingParts` avisa de lo que falta y una versión nueva del presupuesto arrastra lo que se presupuestó por encima de lo reservado.
- **Sin permisos nuevos.** Los usa quien tiene `quotes.manage`; los crea y edita quien tiene además `workOrders.manage`. Recepción puede añadir un trabajo a una OT aunque no pueda crear tareas sueltas: las ha definido el jefe.
- `POST /job-templates/base` carga tres trabajos de partida, sin recambios y con tiempos orientativos.

## Consecuencias

- Un trabajo que solo tiene recambios no deja tarea, así que ese control de repetición no lo cubre.
- El aviso de faltantes no pide el recambio: se pide desde la OT, donde ya queda reservado al recibirlo.
