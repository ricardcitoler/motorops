# Asistente de IA

El asistente contesta preguntas sobre los datos de tu taller y sobre cómo se usa el programa, dibuja gráficos y prepara altas y cambios para que los confirmes. Se abre con **Preguntar a la IA**, el botón de la barra lateral (en el móvil, el icono de estrellas de arriba). Aparece cuando tu taller tiene una IA conectada y tu rol lo permite.

El chat queda abierto mientras cambias de pantalla. Con el botón de ampliar pasa a **página completa** (también en **Asistente**, en el menú) y con el de reducir vuelve a la esquina, con la misma conversación.

![El asistente a página completa, con un gráfico hecho a partir de una pregunta](/wiki/asistente.png)

## Qué puedes preguntar

- **Datos:** «¿Qué órdenes siguen abiertas?», «¿Cuánto hemos cobrado este mes?», «Busca el coche 1234 BCD».
- **Qué máquina ofrecer:** «¿Qué carretilla sirve para subir 1.200 kg a 5 metros?». Contesta con el [Catálogo](./catalogo) y con lo que tu taller haya anotado.
- **Cómo se hace algo:** «¿Cómo doy de alta un vehículo?». Lo busca en esta wiki.
- **Gráficos:** «Hazme un gráfico de los cobros por forma de pago». Con **Guardar en un panel** lo llevas a tus paneles de la [Analítica](./analitica).

Puedes seguir la conversación («ahora por semanas»). Para cambiar de tema, empieza un **Nuevo chat**: contesta mejor si no se mezclan.

## Pedirle que cree o cambie algo

Dile qué quieres con tus palabras: «Da de alta a Marta Pérez, teléfono 600 123 123», «Ponle 56.000 km al 1234 BCD» o «Dale cita el lunes a las 9 y media».

1. El asistente te enseña una tarjeta con los datos. Si es un cambio, verás el valor anterior tachado y el nuevo al lado.
2. **Revísala.** Fíjate en que sea el registro correcto y en la fecha.
3. Pulsa **Guardar**, o **Descartar** si algo no está bien. Hasta entonces no se guarda nada.

Puede preparar clientes, vehículos, citas, órdenes de trabajo y sus tareas, recambios, proveedores y máquinas de la flota, siempre que tu rol te deje hacerlo en su pantalla. Va de uno en uno: para un cliente nuevo con su coche, guarda primero el cliente y pide después el coche.

Lo que dejes sin contestar espera en **Mi cuenta**, en **Cambios por confirmar**, durante 7 días. Si mientras tanto alguien cambia ese mismo dato, no se guarda y tendrás que pedirlo otra vez. Lo que guardas queda en la auditoría a tu nombre.

## Tus chats

Cada chat se guarda solo. En **Chats** tienes la lista: pulsa uno para seguirlo donde lo dejaste. En el menú «⋯» de cada uno puedes:

- **Cambiar el nombre.** Al principio lleva tu primera pregunta.
- **Compartir con el taller.** Lo podrán leer quienes usan el asistente, incluidas tus preguntas, pero solo tú puedes seguirlo. Cada persona ve únicamente las respuestas con datos que su rol le permite ver; si falta alguna, un aviso se lo dice. Con **Dejar de compartir** vuelve a ser solo tuyo.
- **Borrar chat.** No se puede deshacer.

Mientras no lo compartas, un chat solo lo ves tú: tampoco lo ve quien administra el taller. Los que otros comparten salen en **Compartidos contigo**. Un gráfico guardado en un chat enseña los datos del día en que lo pediste.

## Qué no hace

- **No ve más que tú.** Usa tus permisos: si no puedes abrir un registro, el asistente tampoco te lo enseña.
- **No guarda nada sin ti.** Prepara altas y cambios, y tú decides. Los gráficos sí los guarda en tus paneles si se lo pides.
- **No borra, ni cambia el estado de una orden, ni mueve existencias, ni factura, ni cobra.** Eso se hace en su pantalla.
- **No enseña cifras sin origen.** Antes de que la veas, el programa comprueba que cada número y cada enlace de la respuesta salga de tus datos o de lo que has escrito. Si no, la IA la repite, y si sigue sin cuadrar te dice que no ha podido contestar.
- **Aun así puede equivocarse**, por ejemplo al elegir el dato o al explicarlo con palabras. Comprueba lo importante en la ficha o en la analítica.

## Conectar una IA

Viene apagado. En **Conexiones de IA**, dentro de Administración, quien administra el taller:

1. Pulsa **Conectar** junto a la IA que quiera: Claude, ChatGPT, Gemini, Mistral o un modelo local. Las que el servidor no tiene preparadas salen como «No disponible», con lo que les falta.
2. Escribe la clave de API de la cuenta del taller en ese proveedor. **Conseguir clave** abre la página donde se crea. Se guarda cifrada y no se vuelve a enseñar. El modelo local no la necesita.
3. Pulsa **Ver los modelos disponibles**, elige uno y guarda.
4. Con **Probar conexión** comprueba que contesta. La prueba es una pregunta mínima, que el proveedor también cobra.

Solo hay una IA conectada a la vez: al conectar otra, sustituye a la anterior. **Desconectar** apaga el asistente y borra la clave.

El consumo lo cobra el proveedor en esa cuenta. Pon allí un límite de gasto si quieres un tope.

Con un proveedor externo, las preguntas y los datos que hagan falta para contestarlas salen hacia su servicio, y pueden incluir nombres, teléfonos o matrículas. Cada proveedor decide cuánto tiempo los conserva, y puede variar según el modelo: revísalo antes de activarlo. Con un modelo local los procesa el que ha instalado quien administra el servidor.

Para que una persona no lo use, quítale «Usar el asistente de IA» en su rol.

## Conectar otra aplicación de IA (MCP)

También puedes consultar el taller desde aplicaciones compatibles con MCP, como Claude Code, VS Code o Cursor.

1. En **Conexiones de IA**, quien administra el taller pulsa **Permitir conexiones**.
2. En **Mi cuenta**, cada persona pulsa **Nueva clave**, le pone un nombre y elige cuándo caduca.
3. Elige la aplicación y copia lo que te enseña donde te indica. La clave solo se enseña una vez.

La aplicación también puede prepararte altas y cambios: los revisas y guardas en **Mi cuenta**, en **Cambios por confirmar**. Ella no puede guardarlos.

La aplicación ve lo mismo que tú y los datos que consulte salen hacia ella. Si pierdes una clave, revócala en **Mi cuenta**. Al cambiar la contraseña se borran todas. Quien administra el taller ve en **Conexiones de IA** las claves de todos, con su último uso, y puede revocar cualquiera.
