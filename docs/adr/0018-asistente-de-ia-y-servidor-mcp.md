# ADR 0018: Asistente de IA y servidor MCP

**Castellano** · [English](../en/adr/0018-asistente-de-ia-y-servidor-mcp.md)

Estado: aceptada (Ricard, 24/12/2026: proveedor por empresa, con su propia clave y apagado hasta que un administrador lo active)

## Contexto

Se quiere preguntar al programa en lenguaje normal: por los datos del taller, por cómo se hace algo o para que dibuje un
gráfico. El modelo puede ser de pago (Claude, ChatGPT, Gemini, Mistral) o uno local, y nadie debe obtener de la IA un
registro que no pueda ver en su pantalla.

## Decisión

### Herramientas cerradas, no acceso a la base

- La IA no escribe SQL ni recibe la base. Solo puede llamar a ocho herramientas (`assistant/assistant.tools.ts`): buscar,
  listar y leer registros, ver el catálogo de datos, calcular cifras, ver paneles, guardar gráficos y leer la wiki.
- Cada herramienta llama a **los mismos servicios que las pantallas**, con el usuario que pregunta: taller, permisos y
  `workOrderScope` son los de siempre. `RECORDS` declara el permiso de cada tipo y un test lo compara con el usuario.
- No modifican ni borran datos del taller. Escriben gráficos en los paneles de quien pregunta y propuestas de alta o edición,
  que solo la persona puede guardar (ADR 0021).
- El enlace público del presupuesto se quita de todo lo que devuelven.

### Dos puertas a las mismas herramientas

- **Asistente** (`POST /assistant/chat`, `@nestjs/ai`): la conversación va dentro de la aplicación, con la sesión del
  usuario. Se guarda en la base (ADR 0019) y del navegador solo llega la pregunta, así que no puede colar resultados falsos
  de herramientas ni instrucciones del sistema.
- **MCP** (`/api/v1/mcp`, `@nestjs/mcp`): para aplicaciones de fuera, como Claude Code. Se entra con una clave personal
  (`McpKey`): se guarda su huella, caduca, solo vale en esa ruta y se comprueban en cada petición el acceso de la persona,
  su permiso y que el taller lo permita. Cambiar la contraseña las borra. La cookie de sesión no vale en esa ruta.

### Proveedor por taller

- `AiSettings` guarda proveedor, modelo y clave cifrada (`AI_SECRET_KEY`). La clave no vuelve a salir de la API y, al
  cambiar de proveedor, hay que escribir otra: la guardada nunca se manda a un proveedor distinto.
- Sin fila no hay IA y no sale ningún dato. Lo activan quienes tienen `settings.manage`; lo usan quienes tienen
  `assistant.use`. Los cambios quedan en auditoría, sin la clave.
- Las direcciones de los proveedores son fijas. La del modelo local (`AI_LOCAL_URL`) la pone quien despliega: si la
  escribiera un taller, podría hacer que el servidor llamara a su red interna.

### Lo que escribe el modelo no es de fiar

- Los registros contienen texto de clientes, que puede intentar dar instrucciones al modelo. Lo peor que consigue es una
  respuesta o una propuesta equivocadas: ninguna herramienta cambia datos sin que la persona lo confirme, y las respuestas se pintan **sin imágenes ni enlaces
  externos**, para que no pueda sacar datos en una dirección.
- Si todas las consultas de cifras de una respuesta fallan, la web avisa de que los números no son de fiar. Se añadió al
  ver que un modelo local pequeño se los inventaba.

### Chat y panel de conexiones

- El chat es una ventana flotante en el marco de la aplicación, y `/asistente` es el mismo chat a página completa: comparten la
  conversación abierta. Quien puede conectar una IA ve el botón aunque esté apagado.
- `/conexiones` (`settings.manage`) reúne proveedor, prueba de conexión y claves MCP de todo el taller, que ese permiso puede
  revocar pero no ver. La prueba (`POST /assistant/settings/test`) manda las herramientas de verdad, para descubrir también un
  modelo que no sabe usarlas.
- Al modelo se le dan los periodos habituales ya calculados y las fechas en la hora del taller: los modelos locales
  pequeños se equivocan al restar meses o al convertir desde UTC.

## Consecuencias

- Límites: 20 preguntas por minuto, 10 pasos y 400.000 tokens por pregunta. No hay un tope de gasto mensual: se pone en la
  cuenta del proveedor.
- Con MCP, los datos consultados salen hacia la aplicación que conecte cada persona. Por eso se activa aparte.
- Un tipo de registro nuevo se añade a `RECORD_TYPES`, `RECORDS` y los dos `switch` de las herramientas. Un dato nuevo del
  catálogo (ADR 0017) lo ven las herramientas sin hacer nada.
- Un modelo local pequeño contesta, pero tarda más y se equivoca más. Con `qwen3:14b` en una tarjeta de 16 GB, cada
  pregunta tardaba entre 6 y 80 segundos; sin su razonamiento previo (`reasoningEffort: 'none'`), con el catálogo de datos en
  las instrucciones y los resultados en frases (`summary.ts`), entre 2 y 11. Ollama necesita al menos 16.000 tokens de contexto (`OLLAMA_CONTEXT_LENGTH`).
