# ADR 0010: Flota de maquinaria y contratos (alquiler, venta, renting y leasing)

**Castellano** · [English](../en/adr/0010-flota-de-maquinaria-y-contratos.md)

Estado: propuesta (pendiente de revisión de Ricard)

## Contexto

Además de reparar, el taller tiene maquinaria propia (carretillas elevadoras, transpaletas, apiladores, vehículos
eléctricos e implementos como pinzas) que alquila, vende o cede en renting o leasing a sus clientes.

## Decisión

- `Machine`: máquina propia del taller con número de flota único (`code`), categoría, energía, capacidad, horómetro,
  datos de adquisición y tarifas de referencia. Su `status` es `AVAILABLE`, `ON_CONTRACT`, `MAINTENANCE`, `SOLD` o
  `RETIRED`; `ON_CONTRACT` y `SOLD` solo los ponen los contratos, a mano solo se pasa entre los otros tres.
- `FleetContract`: contrato de una máquina con un cliente, numerado por taller (`CF-00001`) en la transacción que lo
  crea. Tipo `RENTAL | SALE | RENTING | LEASING`; estados `DRAFT → ACTIVE → CLOSED` y `CANCELLED` desde borrador o
  activo (`CONTRACT_TRANSITIONS` en shared). Fechas de calendario (`date`), importe por periodo (`DAY | WEEK | MONTH`;
  la venta es `ONE_OFF`, renting y leasing son mensuales), fianza, valor residual (solo leasing), entidad financiera y
  mantenimiento incluido.
- Activar, cerrar y anular bloquean la fila de la máquina (`FOR UPDATE`) y cambian su estado en la misma transacción,
  con `AuditEvent`. Cerrar fija el último día real (hoy por defecto) y pasa el horómetro de la devolución a la máquina.
- PostgreSQL impide dos contratos vivos (borrador o activo) de la misma máquina en fechas que se pisan
  (`EXCLUDE ... daterange(startDate, endDate, '[]')`, sin fin = abierto), un número de serie repetido (índice
  parcial) e importes u horómetros incoherentes (`CHECK`).
- Permisos: `fleet.view` (todos menos mecánico), `fleet.manage` (máquinas: admin, recepción, jefe de taller),
  `fleet.contracts` (admin, recepción, administración) y `fleet.viewCost` (coste de adquisición: admin y administración).
- El total previsto (`expectedTotal`) se calcula en shared con céntimos exactos; no incluye fianza ni opción de compra.

## PDF del contrato

`GET /fleet/contracts/:id/pdf` lo genera al pedirlo con pdfkit (no se guarda: refleja siempre el estado actual; borrador y anulado llevan marca de agua) con cláusulas orientativas por tipo. La ficha `/flota/contratos/:id` lo muestra en un `iframe` con el visor del navegador, más «Abrir en otra pestaña» y «Descargar» (`?download=1`).

## Fuera de alcance (por ahora)

Facturar las cuotas de los contratos, mantenimientos preventivos de la flota por horas, firma del contrato en tablet
y que el buscador general encuentre máquinas.
