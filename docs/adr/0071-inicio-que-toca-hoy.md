# ADR 0071: El inicio dice qué toca hoy

**Castellano** · [English](../en/adr/0071-inicio-que-toca-hoy.md)

Estado: propuesta (pendiente de revisión de Ricard)

## Contexto

El inicio mezclaba las cifras del mes con el trabajo del día y enseñaba «7 abiertas» junto a «13 en el taller» sin explicar
la diferencia (las completadas que nadie ha recogido).

## Decisión

- `GET /reports/today` devuelve cuatro listas, cada una con su total y recortada a 50, solo si el rol puede verla:
  - **Entregas**: prometidas para hoy o antes sin entregar, y las completadas que siguen en el taller.
  - **Llamadas**: citas pedidas por internet, presupuestos enviados antes de hoy sin respuesta y vehículos listos sin aviso
    enviado ni en marcha.
  - **Piezas que llegan**: pedidos enviados cuya fecha prevista es hoy o ya ha pasado, con las órdenes que los esperan.
  - **Trabajos parados**: en espera, y en curso sin tiempo ni cambios desde hace cuatro días (un fin de semana no cuenta como parado).
- La página separa el día (arriba, se refresca sola) de las «Cifras del mes», que conservan su selector.
- «OT abiertas» dice también cuántas están listas para recoger; la suma es lo que hay en el taller.

## Límites

- Las llamadas no se marcan como hechas: salen de la lista cuando el cliente contesta, se confirma la cita o se entrega el vehículo.
- Un pedido sin fecha prevista no aparece.
