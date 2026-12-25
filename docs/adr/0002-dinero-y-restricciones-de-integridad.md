# ADR 0002: Dinero, unicidad por taller y restricciones en la base

**Castellano** · [English](../en/adr/0002-dinero-y-restricciones-de-integridad.md)

Estado: aceptada (fase 1, diciembre de 2026).

## Decisión

- **Dinero**: `Decimal` en PostgreSQL (`numeric(10,2)` para costes por hora). En la API viaja como texto decimal (`"18.50"`), validado con `moneySchema` de `packages/shared`; nunca como `number` de JavaScript. La web solo lo formatea para mostrarlo.
- **Datos salariales**: `hourlyCost` sale de la API solo para los roles con `employees.viewCost` (Administrador y Administración); al resto le llega `null`. Ocultarlo en la web no basta.
- **Unicidad por taller**: matrícula (normalizada a mayúsculas sin espacios ni guiones), código de trabajador y VIN se acotan al taller con índices únicos `(organizationId, ...)`. El VIN es opcional, así que su índice es parcial (`WHERE vin IS NOT NULL`), escrito a mano en la migración. Una violación de unicidad (P2002 de Prisma) se responde con 409.
- **Referencias entre talleres imposibles en la base**: `Vehicle → Customer` y `Employee → Membership` usan FKs compuestas `(organizationId, id)`. Aunque un servicio olvidara comprobarlo, PostgreSQL rechazaría un vehículo con un cliente de otro taller. El servicio lo comprueba antes para responder 404 en lugar de un error de FK.
- **Invariantes en CHECK**: kilometraje no negativo, año entre 1900 y 2100 y coste por hora no negativo.
- **Sin borrado** de clientes, vehículos ni trabajadores: los trabajadores se desactivan (`active: false`). Las FKs son `ON DELETE RESTRICT`.
