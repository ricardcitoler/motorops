# ADR 0024: segundo factor voluntario y avisos de cuenta

**Castellano** · [English](../en/adr/0024-segundo-factor-y-avisos-de-cuenta.md)

Fecha: 2026-12-25. Estado: aceptada.

## Contexto

Con la contraseña de una persona se entraba en su cuenta desde cualquier sitio, y su dueño no se enteraba si alguien se la cambiaba.

## Decisión

- **Código de una aplicación (TOTP, RFC 6238), voluntario y por cuenta**, en Mi cuenta. No se activa a nadie ni se obliga. Se calcula con `node:crypto` (`auth/totp.ts`), sin dependencias nuevas ni servicios de fuera. Nada de SMS: cuestan dinero y se pueden desviar.
- **Activarlo** pide la contraseña y no cambia nada hasta comprobar un código de la aplicación recién vinculada. Entonces cierra las sesiones que hubiera abiertas sin él. **Quitarlo** pide la contraseña y un código.
- **Entrar en dos pasos sin nada a medias en el servidor:** `/auth/login` contesta 401 con `TWO_FACTOR_REQUIRED` si la contraseña es buena, y `/auth/login/code` recibe email, contraseña y código juntos. Este segundo contesta lo mismo falle lo que falle.
- **Un código vale una vez** (se guarda el último paso usado, con la fila bloqueada) y se admite un paso de 30 segundos de desfase del reloj. A los cinco fallos la cuenta deja de aceptar códigos 15 minutos, vengan de la IP que vengan.
- **Diez códigos de recuperación** de 80 bits y un solo uso, de los que solo se guarda la huella. No entran en ese bloqueo: así nadie deja fuera al dueño fallando a propósito.
- **El secreto se cifra con `TOTP_SECRET_KEY`.** Sin ella no se ofrece. Si falta o cambia después, a quien lo tenga activado solo le valen los códigos de recuperación: nunca se salta.
- **Quien se queda sin móvil ni códigos** lo pide a un administrador, que lo quita en Accesos. Si la cuenta está en otro taller no puede, por lo mismo que no puede cambiarle la contraseña, y le toca a quien administra el servidor.
- **Avisos por correo** (`AccountNotice`, los envía el worker) al cambiar la contraseña por cualquier vía, al activar o quitar el segundo factor y al usar un código de recuperación. Van siempre: no dependen de las reglas de avisos ni del consentimiento.

## Consecuencias

- Recuperar la contraseña por correo no quita el segundo factor.
- Las claves de MCP no lo piden: solo se crean con la sesión abierta y caducan.
- Protege de una contraseña robada, no de quien engaña a la persona para que escriba el código en una página falsa. Para eso harían falta llaves de acceso (passkeys).
- No hay forma de exigirlo a todo el taller. Si hiciera falta, sería una opción de Ajustes.
