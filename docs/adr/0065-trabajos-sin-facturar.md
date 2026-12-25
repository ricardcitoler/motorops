# ADR 0065: Trabajos terminados sin facturar

**Castellano** · [English](../en/adr/0065-trabajos-sin-facturar.md)

Estado: aceptada (bloque 2 de las mejoras de diciembre, 25/12/2026).

## Decisión

- La lista se calcula, no se guarda: OT completada o entregada sin factura ordinaria, ni siquiera en borrador (`GET /invoices/uninvoiced`).
- El importe es el mismo que pondría la factura: el último presupuesto aceptado o, si no hay, `linesFromWorkOrder`.
- Una garantía o un repaso se quedarían ahí para siempre, así que una OT se puede marcar como que no se cobra
  (`WorkOrder.noChargeReason`, motivo obligatorio, `invoices.manage`, con auditoría). Prepararle una factura borra la marca.

## Consecuencias

Una OT cuya factura se rectificó entera no vuelve a la lista: solo cabe una factura ordinaria por OT. Los trabajos a máquinas de la
flota no salen, porque la mayoría los paga el taller; se cobran desde su propio parte (ADR 0051).
