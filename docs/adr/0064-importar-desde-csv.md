# ADR 0064: Importar listados desde un CSV

**Castellano** · [English](../en/adr/0064-importar-desde-csv.md)

Estado: aceptada (bloque 2 de las mejoras de diciembre, 25/12/2026).

## Contexto

Un taller que empieza ya tiene sus clientes, vehículos y recambios en otro programa o en Excel. Pasarlos a mano es el mayor freno.

## Decisión

- **Cinco listados**: clientes, proveedores, vehículos, máquinas de clientes y recambios, declarados en `IMPORTS` (`packages/shared`)
  con los nombres de columna que se reconocen en castellano, catalán e inglés. La persona puede cambiar el emparejamiento.
- **Un solo camino** (`POST /imports/:kind`): sin `confirm` hace el mismo recorrido y no escribe. Se manda el archivo entero, y no las
  filas ya leídas, para que la API valide todo por su cuenta con los esquemas de las altas.
- **Solo añade.** Lo que ya existe se cuenta y no se toca, así que repetir el archivo corregido es seguro. Las filas con problemas no
  impiden importar el resto, y todo lo que se crea va en una transacción con un bloqueo por taller.
- **Existencias**: solo para recambios nuevos y siempre con su `StockMovement` (`InventoryService.openingStock`).
- **CSV y no Excel**: evita una dependencia que lea archivos de fuera. La web detecta un `.xlsx` y explica cómo guardarlo.

## Consecuencias

Un cliente sin NIF se reconoce por su nombre: dos personas que se llamen igual y sin NIF se importan como una. Un número con un solo
punto y tres cifras detrás («1.234») se lee como mil doscientos treinta y cuatro. Límites: 5 MB y 5.000 filas. La flota propia no se
importa.
