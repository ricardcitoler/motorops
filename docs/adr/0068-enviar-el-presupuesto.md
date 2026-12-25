# ADR 0068: Enviar el presupuesto y marcarlo a mano son dos acciones

**Castellano** · [English](../en/adr/0068-enviar-el-presupuesto.md)

Estado: aceptada (petición de Ricard, 25/12/2026).

## Contexto

«Marcar como enviado al cliente» también le mandaba el aviso con el enlace. El nombre no lo decía y, si el aviso no podía salir
(sin email, sin consentimiento o con la regla apagada), nadie se enteraba en la pantalla del presupuesto.

## Decisión

- **`POST /quotes/:id/send` envía** y `POST /quotes/:id/mark-sent` solo lo marca. Los dos fijan la validez, cierran las líneas y
  crean el enlace del cliente.
- **Sigue siendo el aviso `QUOTE_SENT`** (ADR 0009), con su regla, su plantilla y el consentimiento del cliente. `recipient` del
  `QuoteDto` dice a dónde iría o por qué no saldría, con la misma función que usa el worker (`decideDelivery`). La web solo ofrece
  enviar cuando puede salir.
- **`send` sobre un presupuesto ya enviado lo vuelve a mandar**, si es la última versión y sigue vigente. Con uno en cola da 409. La
  validez no cambia y los avisos con retraso (`OFFSET`) no se repiten.
- **El resultado se ve en el presupuesto** (`deliveries`). Un presupuesto enviado sin ninguno es que se marcó a mano.

## Consecuencias

Apagar el aviso «Presupuesto enviado» quita también el botón de enviar; la pantalla lo explica y enlaza a los avisos.
