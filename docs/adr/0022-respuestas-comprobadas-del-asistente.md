# ADR 0022: respuestas comprobadas del asistente

**Castellano** · [English](../en/adr/0022-respuestas-comprobadas-del-asistente.md)

Fecha: 2026-12-24. Estado: aceptada.

## Contexto

El asistente, sobre todo con el modelo local, a veces escribe una cifra que nadie le ha dado, añade condiciones a una consulta o repite un error de una respuesta anterior. Las instrucciones lo reducen, pero no lo impiden, y una respuesta de la que no te puedes fiar no sirve.

## Decisión

- **El control es del programa, no del modelo** (`assistant/guard.ts`). Envuelve al modelo de cualquier proveedor y retiene cada respuesta hasta comprobarla.
- **Cada cifra y cada enlace a un registro tienen que estar** en lo que han devuelto las herramientas en esa respuesta o en lo que ha escrito la persona (`grounding.ts`). Las respuestas anteriores no cuentan como fuente, así que un error no pasa de una a otra. Se admiten el redondeo y los cambios de unidad (mm a m, minutos a horas); una cuenta hecha por el modelo, no.
- Si algo no cuadra, el modelo la repite, dos veces como mucho y sabiendo qué falla. Si insiste, la persona lee que no se ha podido contestar.
- **De la búsqueda en el catálogo se quita lo que nadie ha escrito**: energía, tipo, entorno y medidas, mirando también la unidad («6 metros» no son 6.000 kg). Para «la que más…» solo cuenta la última pregunta, salvo que señale a lo de antes («de esas»).
- **Los máximos, los mínimos y las comparaciones los hace la herramienta** sobre todos los registros: `rank` en `find_catalog_machines` (`catalog/ranking.ts`) y `sortBy` en `list_records`. El modelo elegía la mayor de las pocas que veía, con cifras reales, y el control no lo notaba. «La más grande» es siempre la que más peso carga.
- **Las herramientas dan hecho lo que el modelo tendría que calcular.** `query_data` nombra cada tramo con sus dos fechas: solo con el lunes, el modelo se inventaba el final de la semana y el control rechazaba una respuesta que por lo demás era buena. Un tipo de gráfico que la consulta no admite se cambia por el más parecido (`fittingChart`).
- **De lo que la pregunta no dice decide el programa** (`asAsked`): lo pendiente de cobro no lleva periodo; un gráfico por semanas o meses sin fechas son las últimas 8 semanas o los últimos 6 meses, y sus días se escriben debajo de la respuesta; «cuántas» y «cuánto» de una deuda eligen la medida, y la consulta da siempre las dos cifras.
- **Un nombre de la pregunta que ninguna herramienta ha devuelto no se da por bueno** (`unknownNames`): con un cliente que no existe, el modelo consultaba el total de todos y decía que era suyo.
- **Junto a un gráfico se quitan las imágenes y los botones inventados** (`tidy`), y el modelo local se para al empezar una imagen incrustada.
- **No se afirma lo que levanta una máquina a una altura que su ficha no trae** (`unprovenLoads`): las cifras son las de la pregunta, así que el control de cifras no lo nota. Si el modelo insiste, se quita esa frase.
- **También se mide lo que el control rechaza**: con `AI_GUARD_LOG=<archivo>` la API apunta cada rechazo, y hay que leerlos para saber si la respuesta era mala.
- **Debajo de una respuesta del catálogo hay un aviso escrito por el programa** (`assistant/catalog-notice.ts`): cuántas fichas cumplen y cuántas salen, con enlace a todas; qué condición no se ha usado, y qué dato no consta. No pasa al historial del modelo.
- Las comprobaciones entienden preguntas y respuestas en castellano, catalán e inglés.
- `pnpm --filter api eval:assistant` hace preguntas encadenadas al modelo conectado y cuenta los fallos. Hay que pasarla antes y después de tocar instrucciones, herramientas o modelo.

## Consecuencias

- La respuesta aparece entera cuando está comprobada, no palabra a palabra, y tarda más si hay que repetirla.
- `unknownNames` solo mira nombres de dos palabras o más.
- No detecta una cifra que existe pero se ha puesto en el sitio equivocado, ni una explicación con palabras equivocada.
- El servidor MCP no pasa por aquí: ahí contesta la aplicación de cada uno.
