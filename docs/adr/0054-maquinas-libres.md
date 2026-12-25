# 0054. Máquinas libres y alquileres vencidos

**Castellano** · [English](../en/adr/0054-maquinas-libres.md)

Fecha: 2026-12-25 · Estado: aceptada

## Contexto

Quien coge el teléfono necesita saber qué carretilla puede ofrecer y para cuándo, y nada avisaba de un alquiler cuya fecha de vuelta ya había pasado: seguía activo sin que lo dijera el inicio.

## Decisión

- `GET /fleet/availability` calcula los huecos con los contratos en borrador y activos, los mismos que PostgreSQL no deja solapar. No se guarda nada. `freeWindow` e `isBooked` (shared) son las dos reglas.
- Una máquina que tenía que haber vuelto y no ha vuelto no cuenta como libre ningún día: ofrecerla sería prometer algo que no se tiene.
- Con fechas, solo salen las que están libres todos esos días. Sin ellas, todas, con las próximas seis semanas.
- Cualquiera que vea la flota ve los días; el cliente y el contrato, solo con `fleet.viewContracts`.
- Los alquileres vencidos salen arriba en Flota y en el inicio.

## Consecuencias

- Una máquina «por revisar» o en mantenimiento sale con esa marca, pero no se sabe cuándo estará lista: no hay fecha de fin de una reparación.
- Se manda la flota entera sin paginar.
