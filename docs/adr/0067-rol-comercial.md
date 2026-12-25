# ADR 0067: Rol de comercial

**Castellano** · [English](../en/adr/0067-rol-comercial.md)

Estado: aceptada (Ricard lo pidió el 25/12/2026).

## Decisión

- Rol de serie `SALES`, que se asigna como los demás y se puede copiar para ajustarlo.
- Lleva clientes, vehículos, agenda, consentimientos de avisos, contratos de la flota y catálogo. Lee órdenes, existencias,
  presupuestos y facturas, porque necesita saber qué tiene, qué se le hace y qué debe cada cliente.
- No tiene ningún permiso de costes (`inventory.viewCost`, `fleet.viewCost`, `employees.viewCost`), trabajadores, tiempos,
  compras, analítica, auditoría ni ajustes. Tampoco prepara presupuestos ni facturas ni anota cobros.
- `sales-role.e2e-spec.ts` pone costes reconocibles en un taller y los busca en todas las lecturas de la API que constan en
  OpenAPI y en las herramientas del asistente. Una ruta de lectura nueva sin parámetros entra sola en la prueba.

## Consecuencias

La exportación a CSV usa las mismas lecturas, así que sus columnas de coste salen vacías. El precio de los contratos sí lo ve:
es lo que negocia. Las ofertas de máquinas, cuando se hagan, necesitarán su permiso y dárselo a este rol.
