# ADR 0062: Lo que debe un cliente

**Castellano** · [English](../en/adr/0062-lo-que-debe-un-cliente.md)

Estado: aceptada (bloque 2 de las mejoras de diciembre, 25/12/2026).

## Contexto

La ficha del cliente enseñaba sus datos y vehículos, pero no sus órdenes, facturas ni contratos. Al sumar lo que debe apareció un
error: una factura sin cobrar y anulada con su rectificativa seguía contando como pendiente en todas partes.

## Decisión

- **Pendiente = total + rectificativa emitida − cobrado**, nunca por debajo de cero en una factura rectificada. Una rectificativa en borrador aún no descuenta. En SQL
  es `DUE` (`billing.service.ts`) y lo usan el listado `open`, el límite de un cobro y la ficha del cliente.
- **Estado `RECTIFIED`** («Rectificada») para la factura que ya no se debe sin haberse cobrado del todo.
- **`GET /customers/:id/account`** (permiso `billing.view`) da lo pendiente y lo vencido. Los listados de OT y facturas admiten
  `customerId`, y la ficha los enseña en pestañas según los permisos de quien mira.

## Consecuencias

Si una factura cobrada se rectifica, el dinero a devolver no sale como saldo del cliente: la aplicación no registra devoluciones de
dinero.
