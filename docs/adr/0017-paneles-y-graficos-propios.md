# ADR 0017: Paneles y gráficos propios

**Castellano** · [English](../en/adr/0017-paneles-y-graficos-propios.md)

Estado: propuesta (pendiente de revisión de Ricard)

## Contexto

La analítica es igual para todos los talleres, y cualquier cambio en un gráfico depende de una versión nueva. Cada
taller quiere seguir cifras distintas, quitar lo que no mira y compartir su panel con el equipo.

## Decisión

### Un catálogo de datos, sin GraphQL ni SQL libre

- `METRICS` (`packages/shared/src/metrics.ts`) declara los datos que se pueden dibujar: medidas, dimensiones, unidad y
  permiso de cada uno. `POST /analytics/query` recibe una consulta de ese catálogo (dato, medida, agrupación, división
  y filtros), la valida con Zod y la traduce con fragmentos de SQL constantes (`analytics/metric-sources.ts`). De la
  petición solo llegan a la base valores parametrizados.
- GraphQL se descartó: resuelve qué campos se leen, no cómo se suman o agrupan, y habría que repetir los permisos en
  cada resolutor. SQL libre se descartó porque ningún filtro de texto garantiza el aislamiento entre talleres.
- El taller sale de la sesión y se añade siempre a la consulta. Las órdenes pasan además por `workOrderScopeSql`, el
  equivalente en SQL de `workOrderScope`.

### Paneles

- Una tabla `Dashboard` con las tarjetas en JSON (`widgets`), validadas con `widgetSchema` al escribir. Una tarjeta se
  lee y se guarda siempre con su panel, así que una tabla aparte no aportaba nada.
- Un panel es de quien lo crea. Compartirlo (`dashboards.share`) lo enseña a todo el taller, y solo su dueño lo cambia;
  los demás pueden copiarlo. El panel de inicio es de cada dueño (índice parcial único).
- **Compartir un panel no comparte los datos.** Cada tarjeta se calcula con los permisos de quien mira; si no puede ver
  el dato, la tarjeta lo dice y no llega ninguna cifra.
- La analítica general sigue igual y es el punto de partida: «Personalizar» crea una copia. Cuatro gráficos que cruzan
  dos datos no salen del catálogo y se ofrecen como preparados (`PRESET_WIDGETS`).

### Dibujo

- Formas cerradas (cifra, columnas, líneas, barras y tabla) con reglas en `chartWidgetSchema`: las medias no se apilan,
  las líneas y columnas van sobre el tiempo y una cifra no se agrupa. El editor solo ofrece lo que encaja.
- Como máximo cuatro series con color; el resto se suma en «Otros», en gris.

## Consecuencias

- Un dato nuevo se añade en tres sitios que se comprueban solos: el catálogo, su SQL (TypeScript obliga a traducir cada
  medida y dimensión) y sus nombres en `messages/*.json` (`check-messages.mjs`).
- No hay fórmulas propias ni gráficos que crucen dos datos distintos. Si se piden, el sitio es el catálogo.
- El asistente y el servidor MCP usan este mismo catálogo.
