# ADR 0020: catálogo de maquinaria y criterio de recomendación

**Castellano** · [English](../en/adr/0020-catalogo-de-maquinaria.md)

Fecha: 2026-12-24. Estado: aceptada.

## Contexto

Un taller que vende y alquila máquinas de varias marcas tiene comerciales nuevos que no saben de carretillas. Hace falta que encuentren la adecuada y que el asistente de IA conteste con datos del catálogo y con el criterio del taller («en estos casos, esta máquina»).

## Decisión

- **Una sección con fichas estructuradas y, sobre ella, la IA.** No una base de conocimiento de PDF: los filtros por carga, altura y pasillo necesitan números, y un modelo pequeño (Qwen local) lee mal las tablas de un PDF y se inventa lo que falta.
- `CatalogModel` es un modelo que se puede ofrecer; `Machine` es una máquina que el taller tiene. No se unen con una clave ajena: la ficha enseña las máquinas de la flota con la misma marca y modelo.
- **Toda ficha lleva su fuente** (`sourceName` obligatorio, enlace y día en que se comprobó).
- **La capacidad por altura es un dato aparte** (`residualLoads`, una línea «mm: kg»). Con carga y altura, la API quita las que no pueden a esa altura (`capacityAt` de shared); si el fabricante no lo publica, la máquina sale marcada como «sin publicar» en vez de darse por buena.
- **Las anotaciones** (`CatalogNote`) son recomendar o no recomendar, para un modelo o para toda su gama. Son texto libre: quien decide si vienen al caso es la persona o la IA.
- El asistente tiene una herramienta, `find_catalog_machines`, que devuelve pocas fichas en frases con unidades, su enlace, su fuente y las anotaciones del taller, que mandan. Si no sale ninguna, renuncia solo a la energía y al tipo, y dice a cuál; carga, altura, pasillo y entorno son límites físicos y no se quitan. Con todoterreno se ignoran pasillo y entorno, porque el modelo local los arrastra de la pregunta anterior.
- **Las fichas de partida** (`catalog/base-catalog.ts`) se cargan con un botón cuando el catálogo está vacío, y no pisan nada. El seed no borra el catálogo: se escribe a mano.

## Uso del material de los fabricantes

Las condiciones de Jungheinrich no permiten reproducir su contenido, y en Heli España y Mora no se encontraron condiciones que lo permitan. Se guardan solo medidas y prestaciones, con enlace a la ficha original. Sin fotos, textos ni PDF hasta tener permiso escrito de cada proveedor. Esto no es una valoración jurídica.

## Consecuencias

- Las fichas envejecen: `checkedOn` dice cuándo se comprobó cada una.
- No hay precios, fotos ni diagramas de carga completos.
- La capacidad por altura es texto y se compara en la API; con miles de modelos habría que pasarla a tabla.
- El asistente recibe las 40 anotaciones más recientes.
