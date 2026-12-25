# 0055. Revisión periódica de carretillas

**Castellano** · [English](../en/adr/0055-revision-periodica-de-carretillas.md)

Fecha: 2026-12-25 · Estado: aceptada

## Contexto

Un taller de carretillas revisa cada cierto tiempo las suyas y las de sus clientes y deja una hoja por escrito. El INSST publica un modelo en la [NTP 715](https://www.insst.es/documentacion/colecciones-tecnicas/ntp-notas-tecnicas-de-prevencion), una guía de buenas prácticas que no es obligatoria.

## Decisión

- `MachineReview`, de una máquina de la flota o de una de cliente (`Vehicle.kind` MACHINE), nunca de las dos (`CHECK`). La hoja de inspección de la OT (ADR 0041) se queda para los coches: sus puntos y su público son otros.
- Los puntos están en `REVIEW_ZONES` de shared, redactados con palabras propias a partir de leer la guía. Lo que la máquina no lleve se deja sin marcar y el PDF lo dice.
- Una sola hoja a medias por máquina (índice parcial): abrir otra devuelve la que hay. Al terminarla se elige si puede trabajar y cuándo toca la siguiente, y desde entonces no se cambia (trigger).
- «No usar hasta repararla» deja «por revisar» una máquina disponible, para que no se alquile. No toca la que ya está en contrato: lo decide el taller.
- La próxima fecha avisa en el inicio 15 días antes, también la de las máquinas de clientes: es un motivo para llamarles.
- La lista de comprobación de la tablet (`components/check-sheet.tsx`) es la misma que la de entrega y devolución.

## Consecuencias

- La pantalla, el PDF y esta nota dicen que la hoja es una ayuda del taller y no acredita el cumplimiento de ninguna norma.
- La fecha propuesta, un año, es solo un punto de partida editable.
- Sin fotos ni firma; si hacen falta, `Attachment` y la firma de la entrega ya resuelven las dos cosas.
