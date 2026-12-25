# ADR 0019: Conversaciones guardadas y compartidas del asistente

**Castellano** · [English](../en/adr/0019-conversaciones-del-asistente.md)

Estado: aceptada (pedida por Ricard el 24/12/2026: varios chats, individuales y que se puedan compartir). Cambia el ADR 0018,
donde la conversación no se guardaba.

## Contexto

Una conversación mezcla preguntas con datos del taller. Si se comparte, quien la abre puede tener menos permisos que quien
preguntó: no debe leer en ella lo que no puede abrir en su pantalla. Una respuesta es texto libre, así que no se puede
recortar por campos como se hace con una ficha o un gráfico.

## Decisión

- `Chat` (dueño, título, `shared`) y `ChatMessage` (partes que pinta la web). Son privadas: ni un administrador ve las de otro.
  Compartir es con **todo el taller**, de solo lectura; solo su dueño la sigue, la renombra, la comparte o la borra.
- **Cada mensaje guarda los permisos con los que se obtuvo** (`needs`). Mientras el asistente busca, `recordPermissions` apunta
  cada `can(user, permiso)` que se concede; como los servicios solo deciden con `can`, no hay una lista por herramienta que
  mantener. Un mensaje se enseña solo a quien tiene hoy todos esos permisos; si falta alguno, la web avisa de que hay
  mensajes que no se enseñan.
- **Los permisos se heredan.** Lo dicho antes se le recuerda al modelo y puede repetirlo, así que cada mensaje lleva también
  los de los anteriores.
- Si quien pregunta no tiene un `*.viewAll`, su respuesta sale de «sus» registros: se apunta `own:<permiso>` y otra persona
  solo la ve si puede verlos todos.
- La misma regla vale para el dueño: si le cambian el rol, deja de ver lo que ya no puede consultar.
- El navegador manda solo la pregunta y el id de la conversación (lo genera él). Lo anterior lo lee la API de la base, de modo
  que ya no puede inventarse respuestas previas. Al modelo se le recuerdan los últimos 30 mensajes.
- De las herramientas se guarda la salida de los gráficos y, de las demás, solo si funcionaron. Un gráfico guardado es una
  foto del momento en que se pidió.

## Consecuencias

- La regla es prudente: puede ocultar de más (hace falta también `analytics.view` para leer una cifra calculada), nunca de menos.
- Una decisión de permisos que no pase por `can` no quedaría apuntada. `SearchService` recibe un usuario aparte y la
  herramienta apunta solo los tipos que salen: si no, buscar una matrícula exigiría poder ver proveedores y trabajadores.
- Las preguntas las escribe una persona: al compartir se avisa de que también se leerán.
- Las conversaciones no caducan: se borran a mano.
- La respuesta se guarda según se enseña (cada gráfico, propuesta o texto), no al final: si la persona recarga, cierra o la para,
  se conserva lo que ya había visto. Si no se había enseñado nada, queda solo la pregunta.
