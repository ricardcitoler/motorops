# ADR 0041: hoja de inspección

**Castellano** · [English](../en/adr/0041-hoja-de-inspeccion.md)

Fecha: 2026-12-25. Estado: aceptada.

## Contexto

El cliente aprueba mejor lo que ve. El taller ya tenía el enlace público del presupuesto (ADR 0015) y las fotos de la OT (ADR 0013), pero no una forma de decir cómo está el vehículo.

## Decisión

- **Una hoja por OT** (`Inspection`), con 16 puntos de serie por zonas (`INSPECTION_ZONES` de shared, con sus nombres en los mensajes) y los que se añadan a mano. Un `CHECK` exige que cada punto sea de serie o escrito, nunca ambos.
- **Resultado en tres colores**: bien, pronto o urgente, con nota y fotos. Vacío es «sin revisar» y no se le enseña al cliente.
- **Cada toque se guarda solo**, en cola, para que la tablet no pierda nada ni desordene dos toques seguidos.
- **El cliente la ve en el enlace de su presupuesto solo cuando está terminada.** Reabrirla la retira, y queda en Auditoría.
- **Si acepta un presupuesto con la hoja terminada, ya no se puede cambiar**: es lo que vio al decidir.
- Las fotos son `Attachment` con `inspectionItemId`. El enlace público solo sirve las de puntos revisados de una hoja terminada; las demás fotos de la OT siguen siendo internas. Con la hoja terminada no se añaden ni se borran.
- La rellena quien tiene `workOrders.work` (el mecánico, solo en sus OT) y las fotos piden `attachments.manage`.

## Consecuencias

- El cliente acepta o rechaza el presupuesto entero, no punto por punto. Aprobar por partes pide decidir antes cómo se factura lo que se queda fuera.
- La lista de puntos es la misma para todos los talleres.
