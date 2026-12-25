# ADR 0021: Altas y ediciones que propone la IA y confirma la persona

**Castellano** · [English](../en/adr/0021-cambios-propuestos-por-la-ia.md)

Estado: aceptada (pedida por Ricard el 24/12/2026: que la IA y el MCP permitan también crear y editar registros). Cambia el
ADR 0018, donde ninguna herramienta cambiaba datos del taller.

## Contexto

Un modelo se equivoca de registro, inventa un dato que falta y puede obedecer un texto escrito por un cliente en una ficha.
Si guardara por su cuenta, esos fallos acabarían en la base sin que nadie los viera.

## Decisión

- **La IA propone y la persona guarda.** `propose_change` valida el cambio y lo deja en `AssistantChange` como pendiente. No
  toca el registro. Lo guarda la persona en la web, donde ve cada campo con su valor anterior y el nuevo. Lo que se enseña sale
  de la API, no del texto del modelo.
- **Ni el modelo ni la clave de MCP pueden confirmar.** Guardar es una ruta (`POST /assistant/changes/:id/save`) que pide la
  sesión de la web, y no hay herramienta que la llame. En el chat la tarjeta sale en la respuesta; lo propuesto por MCP
  espera en `/mi-cuenta#cambios`.
- **Mismo camino que la pantalla.** `CHANGES` declara por tipo el permiso y el esquema Zod de su formulario, y al guardar se
  llama al mismo servicio. El permiso se comprueba al proponer y otra vez al guardar.
- **Solo su dueño** ve, guarda o descarta una propuesta. En un chat compartido se guarda únicamente su id, sin los datos.
- **No pisa lo de otro.** Si un campo ha cambiado desde la propuesta, al guardar da 409. Caduca a los siete días y dos
  clics a la vez guardan una sola vez. Repetir la misma alta devuelve la pendiente o avisa de que ya está guardada.
- **Queda en auditoría** como `assistant.create` o `assistant.update`, a nombre de quien la confirmó.
- **Qué se puede:** clientes, vehículos, citas, órdenes, sus tareas, recambios, proveedores y máquinas. **Qué no:** borrar,
  cambiar el estado de una orden, mover stock, facturar, cobrar, ni tocar usuarios, permisos o ajustes.

## Consecuencias

- Un tipo nuevo se añade a `CHANGE_TYPES`, a `CHANGES` y a los textos `assistantChanges.*`. Un campo nuevo de un formulario ya
  incluido solo necesita su texto; la guía de campos que lee el modelo sale del esquema.
- Cada registro es una propuesta: un cliente nuevo con su coche son dos, porque el coche necesita el id del cliente.
- Una cita guardada así puede avisar al cliente igual que desde la agenda; la tarjeta lo dice antes de guardar.
- Un modelo local pequeño acierta en lo sencillo, pero puede confundir personas de nombre parecido o el día de la semana. Por
  eso la tarjeta enseña el nombre del registro y la fecha con su día.
- Si el servidor cae entre marcar la propuesta y guardar el registro, queda como guardada sin estarlo.
