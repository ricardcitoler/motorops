# ADR 0063: Recepción en un solo paso

**Castellano** · [English](../en/adr/0063-recepcion-en-un-paso.md)

Estado: aceptada (bloque 2 de las mejoras de diciembre, 25/12/2026).

## Contexto

Recibir un coche que no había venido nunca pedía tres altas en tres pantallas: cliente, vehículo y orden.

## Decisión

- **`POST /work-orders/reception`** recibe un vehículo del taller (`vehicleId`) o uno nuevo (`vehicle`) y, si aún no tiene dueño, un
  cliente elegido o nuevo. Todo va en una transacción que termina en `WorkOrdersService.open`, la misma alta de siempre.
- **La matrícula la busca la web** (`ReceptionForm`) con los listados que ya existen. Si otra persona da de alta la misma mientras
  tanto, lo impide la restricción única y sale el 409 de siempre.
- **No cambia el dueño** de un vehículo que ya tiene uno: responde 409. Es un dato que se corrige en su ficha.
- **Permisos**: `workOrders.create` para la ruta; dar de alta o vincular un vehículo pide además `vehicles.manage`, y un cliente nuevo,
  `customers.manage`.
- «Nueva orden» se mantiene para quien no puede dar de alta vehículos y para buscar por cliente.

## Consecuencias

Un campo nuevo en `createWorkOrderSchema` lo acepta también la recepción, pero hay que añadirlo a mano a `ReceptionForm`. Dos máquinas
de marcas distintas pueden compartir número de serie: el formulario propone la primera y la otra se recibe desde su ficha.
