# ADR 0011: Reparaciones y mantenimientos de la maquinaria

**Castellano** · [English](../en/adr/0011-mantenimiento-de-la-maquinaria.md)

Estado: propuesta (pendiente de revisión de Ricard)

## Contexto

Las máquinas de la flota (ADR 0010) se averían y se mantienen. El taller necesita saber de cada una dónde está ahora
mismo, qué se le ha hecho (avería, trabajo, recambios, quién lo hizo, quién dio el aviso y dónde se ejecutó) y cuándo
toca el próximo mantenimiento, con el aviso suficiente para organizarse.

## Decisión

- `MachineIntervention`: una reparación o un mantenimiento de una máquina, numerada por taller (`IM-00001`). Lleva la
  avería (`fault`), el trabajo hecho (`work`), dónde se ejecuta (`WORKSHOP | CUSTOMER_SITE | ROADSIDE`, con la
  dirección o el punto kilométrico cuando no es en el taller), el horómetro, la mano de obra en minutos, el coste
  externo (grúa, taller ajeno) y quién dio el aviso: un `Employee` del taller (`reportedById`) o alguien de fuera por
  su nombre (`reportedByName`).
- Estados `PLANNED → IN_PROGRESS → DONE`, más `CANCELLED` (`INTERVENTION_TRANSITIONS` en shared, como las OT).
  Empezarla deja la máquina en `MAINTENANCE` y cerrarla la devuelve a `AVAILABLE`, sin pisar nunca `ON_CONTRACT` ni
  `SOLD`, que siguen siendo cosa de los contratos.
- Varios trabajadores por intervención (`MachineInterventionTechnician`, único por intervención y trabajador) y
  recambios apuntados (`MachineInterventionPart`, único por intervención y recambio). Los recambios **no** salen del
  almacén al apuntarlos: salen al cerrar la intervención, en la misma transacción, con
  `InventoryService.machineConsumption` (movimientos `CONSUME` con la clave de idempotencia que manda la web), de modo
  que reenviar el cierre no descuenta dos veces. Cada línea guarda el coste medio del momento.
- Mantenimiento recurrente: al cerrar un mantenimiento con `nextDueOn`, la misma transacción crea la siguiente
  intervención ya `PLANNED` para ese día. Así el próximo mantenimiento es una fila de verdad, no un campo suelto: sale
  en la agenda del día (`?plannedOn=`), avisa en el listado de la flota cuando su día ya pasó (`overdue`) y se puede
  reprogramar o anular como cualquier otra. Una reparación no fija próximo mantenimiento (422).
- Dónde está la máquina (`MachineDto.whereabouts`) se deriva, no se guarda: si hay un trabajo en curso fuera del
  taller es `FIELD` (con el sitio), si lo hay en el taller `WORKSHOP`, si no, el contrato activo la pone con su cliente
  (`CUSTOMER`), y en su defecto es `WAREHOUSE`, `SOLD` o `RETIRED` según el estado. Un dato derivado no se queda
  desfasado.
- Permisos: `fleet.view` (ahora también el mecánico, que ve la máquina y su mantenimiento), `fleet.service` para dar de
  alta, trabajar y cerrar intervenciones (administración no las toca) y `fleet.viewContracts` para leer los contratos,
  que el mecánico no ve: la máquina sí, lo pactado con el cliente no.

## Consecuencias

- El historial no se edita: una intervención cerrada no admite cambios ni recambios nuevos (409); lo que estuvo mal se
  corrige con otra intervención, como el resto del histórico del ERP.
- El coste de una intervención (recambios al coste medio más coste externo) solo lo ven los roles con
  `fleet.viewCost`, como el coste de adquisición de la máquina.
- La mano de obra se apunta a mano en minutos. El tiempo imputado de verdad (`WorkSession`, ADR 0004) cuelga de las
  órdenes de trabajo, que son de vehículos de cliente; unificarlo pediría que una máquina de la flota pudiera abrir OT.
