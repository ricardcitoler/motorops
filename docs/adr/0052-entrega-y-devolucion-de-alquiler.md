# ADR 0052: entrega y devolución de alquiler

**Castellano** · [English](../en/adr/0052-entrega-y-devolucion-de-alquiler.md)

Fecha: 2026-12-25. Estado: aceptada.

## Contexto

Al cerrar un contrato, la máquina quedaba disponible sin que nadie la hubiera mirado, y no había constancia de cómo salió ni de cómo volvió, que es lo que se discute cuando hay un golpe.

## Decisión

- `FleetHandover`: una entrega y una devolución por contrato, con las horas, una lista fija de puntos (correcto o dañado, con nota), fotos (`Attachment.handoverId`) y la firma del cliente. Una venta solo tiene entrega.
- Los puntos van en JSON validado por el esquema de `packages/shared`: siempre se leen y se escriben juntos. Lo que una máquina no tiene se deja sin marcar.
- Los daños nuevos se calculan comparando las dos hojas (`newDamages`); no se guardan.
- Firmada, ni la hoja (trigger) ni sus fotos se cambian.
- Al cerrar el contrato la máquina pasa a **por revisar** (`REVIEW`) y no se puede activar otro contrato hasta que alguien la marca como disponible o la repara. Sin horas en el cierre, valen las de la devolución.
- La hoja no es obligatoria para activar ni para cerrar: hay entregas que no pasan por el taller.

## Consecuencias

- Cobrar un daño se hace con una factura a mano o con el parte de trabajo de la reparación (ADR 0051).
- Anular un contrato activo sigue dejando la máquina disponible: es deshacer un error, no una devolución.
- El mecánico no ve los contratos, así que la hoja la rellena recepción, administración o el jefe de taller.
