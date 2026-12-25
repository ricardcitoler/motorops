# 0053. Mantenimiento por horas de uso

**Castellano** · [English](../en/adr/0053-mantenimiento-por-horas.md)

Fecha: 2026-12-25 · Estado: aceptada

## Contexto

Una carretilla se revisa cada tantas horas de uso, no solo cada tantos meses. La aplicación dejaba apuntar «próximo a las horas» (`nextDueHours`), pero nada lo leía: el aviso solo miraba la fecha. Además ese campo servía para dos cosas distintas, el momento de este mantenimiento y el del siguiente.

## Decisión

- `MachineIntervention.dueHours`: a qué horas toca **este** mantenimiento. `nextDueOn`/`nextDueHours` quedan solo para el siguiente, que se crea al cerrar si se indica una fecha, unas horas o las dos.
- `serviceDue` (shared) decide si ya toca, y es la única regla: vence lo que antes llegue, la fecha o las horas; a 50 horas o menos avisa de que se acerca. Se calcula al leer con el contador de la máquina, no se guarda.
- El contador se actualiza con «Apuntar horas» (`fleet.service`, así que también el mecánico), al cerrar un trabajo y en las hojas de entrega y devolución. Solo sube.
- El aviso sale en el listado y la ficha de la flota y en el inicio, junto a las máquinas devueltas que faltan por revisar.

## Consecuencias

- Sin lecturas del contador no hay aviso por horas. No se estima el uso diario: con pocas lecturas daría fechas inventadas.
- No se avisa al cliente ni por correo; es un aviso interno del taller.
