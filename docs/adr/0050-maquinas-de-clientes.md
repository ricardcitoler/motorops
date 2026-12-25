# ADR 0050: máquinas de clientes

**Castellano** · [English](../en/adr/0050-maquinas-de-clientes.md)

Fecha: 2026-12-25. Estado: aceptada.

## Contexto

La matrícula era obligatoria y el bastidor exigía 17 caracteres, así que la carretilla de un cliente no se podía registrar ni reparar. La flota (`Machine`, ADR 0010) solo guarda las máquinas del propio taller.

## Decisión

- **Una máquina de cliente es un `Vehicle` con `kind = MACHINE`**, no una tabla aparte. Así tiene desde el primer día citas, órdenes, presupuestos, inspección, firmas, fotos y facturas.
- **La matrícula es opcional.** Un `CHECK` exige matrícula o `vin`, que guarda el bastidor de un vehículo (17 caracteres) o el número de serie de una máquina (libre). El número de serie es único por marca, porque dos fabricantes pueden repetir uno corto.
- **`odometer` son horas de uso en una máquina** y kilómetros en un vehículo. La pantalla y los PDF cambian la etiqueta; no hay una segunda columna.
- Al editar una parte, la API vuelve a comprobar el registro entero (`vehicleIssue`).
- Los DTO llevan `plate` y `serial` (este, solo cuando no hay matrícula). El enlace público del presupuesto no enseña el bastidor de un vehículo matriculado.

## Consecuencias

- Las citas por internet siguen pidiendo matrícula.
- Vender una máquina de la flota no la convierte todavía en máquina del cliente: se da de alta a mano.
