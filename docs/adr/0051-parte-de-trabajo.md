# ADR 0051: parte de trabajo en casa del cliente

**Castellano** · [English](../en/adr/0051-parte-de-trabajo.md)

Fecha: 2026-12-25. Estado: aceptada.

## Contexto

Las averías de la flota (ADR 0011) guardaban el trabajo y los recambios, pero no fotos, ni firma del cliente, ni se podían cobrar. Quien repara en la nave del cliente seguía necesitando un parte en papel.

## Decisión

- La intervención **es** el parte: tiene página propia (`/flota/intervenciones/[id]`) y no hay un documento aparte.
- **Para quién es** (`customerId`) se rellena con el cliente del contrato activo y se puede cambiar a mano.
- **Fotos**: los mismos archivos adjuntos que una OT o un vehículo (`Attachment.interventionId`).
- **Firma**: solo con el trabajo cerrado. Como una intervención cerrada ya no se edita, lo firmado no puede cambiar, y la firma es inalterable por trigger. El PDF se genera al pedirlo, por la misma razón.
- **Factura**: un borrador por intervención (índice único) con la mano de obra a la tarifa del taller y los recambios a precio de venta. Las líneas no apuntan al producto, porque las piezas ya salieron del almacén al cerrar el trabajo.

## Consecuencias

- El desplazamiento y el coste externo no pasan solos a la factura: se añaden en el borrador.
- Si el contrato incluye el mantenimiento, decide la persona no facturarlo; el programa no lo impide.
- La máquina propia de un cliente (ADR 0050) se repara con una orden de trabajo, que ya tiene fotos, firmas y factura.
