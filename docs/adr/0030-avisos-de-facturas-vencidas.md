# ADR 0030: Avisos de facturas vencidas

**Castellano** · [English](../en/adr/0030-avisos-de-facturas-vencidas.md)

Estado: propuesta (pendiente de revisión de Ricard)

## Contexto

El taller tenía que mirar a mano qué facturas habían vencido y reclamarlas una a una.

## Decisión

- Tipo `INVOICE_OVERDUE` (categoría facturación, solo email) con disparo `AFTER`: los días que elija el taller después
  del vencimiento. Admite varias reglas para insistir en varios plazos.
- La regla de partida, a los 3 días, nace **desactivada**: reclamar un pago es una decisión del taller.
- Los planifica `apps/worker/src/reminders.ts`, como los demás recordatorios. Solo mira los últimos 7 días de cada plazo,
  para que activarla no reclame de golpe facturas antiguas.
- Al enviar se vuelve a comprobar que siga emitida, sin rectificar y con importe pendiente, y se recalcula ese importe:
  un cobro parcial cambia lo que se reclama y uno completo cancela el aviso. Adjunta el PDF de la factura.

## Límites

- Es un recordatorio, no un requerimiento de pago con efectos legales. No calcula intereses ni recargos.
