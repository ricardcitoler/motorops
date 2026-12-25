# ADR 0035: Archivo del trimestre para la gestoría

**Castellano** · [English](../en/adr/0035-archivo-para-la-gestoria.md)

Estado: aceptada (propuesta 7 de la revisión, aprobada por Ricard el 24/12/2026).

## Contexto

La gestoría pide cada trimestre las facturas emitidas, las recibidas y los cobros. Había que exportar varios listados y el CSV
no separa el IVA por tipo ni incluye los cobros.

## Decisión

- **Un Excel con cuatro hojas** (resumen, emitidas, recibidas y cobros): un CSV no admite varias tablas en un archivo.
- **La API da los datos y la web monta el archivo** (`GET /reports/advisor-export`, `exportar/gestoria/route.ts`), como en el
  resto de exportaciones, porque los textos y el idioma están en la web. Se escribe con `write-excel-file`.
- **Una fila por factura y tipo de IVA.** El IVA emitido se calcula con `documentTotals`, igual que al emitir; el recibido se copia
  de las líneas, porque manda lo que dice la factura del proveedor.
- **Nombre y NIF del cliente, los de la copia guardada al emitir**, no los de su ficha de hoy.
- **Permisos:** `billing.view`; las recibidas, además, `purchases.view`.
- Los borradores no salen, y el resumen dice cuántas recibidas quedan sin registrar.

## Consecuencias

Es un listado de trabajo, no un libro registro ni un modelo de la AEAT. Los pagos a proveedores no van.
