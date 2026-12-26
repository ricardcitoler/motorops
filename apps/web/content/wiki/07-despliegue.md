# Despliegue, base de datos y copias de seguridad

MotorOps guarda todos sus datos en **una sola base PostgreSQL por despliegue**. No hay una base "local" y otra "en la nube" que convivan a la vez: el taller trabaja siempre contra un único servidor de base de datos. Esta página explica las dos formas de poner ese servidor en marcha, cómo protegerlo con copias de seguridad y qué hacer si se cae.

## Dos formas de desplegarlo

Las dos usan la misma imagen de contenedores (`pnpm app:up`, con `infra/docker-compose.app.yml` y el `Dockerfile` de la raíz); lo único que cambia es dónde vive esa máquina.

### 1. Servidor propio (on-premise)

Un PC o un NAS del propio taller, encendido y en la red local, ejecuta `pnpm app:up`.

- **A favor:** los datos nunca salen del taller; funciona sin conexión a internet (salvo para los avisos por email, si se usa un SMTP externo); sin coste de alquiler de servidor.
- **En contra:** si esa máquina se avería, se apaga por un corte de luz o le falla el disco, el taller se queda sin ERP hasta arreglarla; las copias de seguridad hay que guardarlas también en otro sitio (un disco externo, otro PC, un email, una nube de archivos).

### 2. Nube bajo tu control

Un servidor que alquilas (una máquina virtual de un proveedor de nube) ejecuta lo mismo.

- **A favor:** no depende de que una máquina física del taller siga encendida; algunos proveedores ofrecen copias de seguridad automáticas de disco incluidas; se puede acceder desde fuera del taller.
- **En contra:** coste mensual; los datos viven fuera del taller (hay que elegir un proveedor de confianza); sigue siendo un único servidor, así que si se cae, el taller también se queda sin ERP hasta que vuelva.

**Ninguna de las dos protege por sí sola de que el servidor se caiga.** Lo que de verdad protege los datos son las copias de seguridad, y lo que reduce el tiempo sin servicio es, si se quiere ir más allá, una réplica (lo explicamos abajo). Elegir una opción u otra es una decisión de dónde vive la máquina, no de cómo se protegen los datos.

## Copias de seguridad automáticas

Con `pnpm app:up` se pone en marcha también el servicio de copias. No hay que programar nada:

- Hace **una copia al día** de toda la base, fotos y archivos incluidos, a partir de las 3 de la madrugada. Si a esa hora el equipo está apagado, la hace al encenderlo. La primera, nada más instalarlo.
- **Comprueba cada copia** restaurándola en una base aparte y contando las filas de cada tabla. Solo si todo cuadra la da por buena.
- Guarda las **30 últimas buenas** en la carpeta que elijas.
- En **Ajustes** se ve cuándo se hizo la última, y si pasan dos días sin una buena, el administrador ve un aviso en el inicio.

La instalación con `infra/docker-compose.demo.yml` es para probar y no hace copias.

### Elige dónde se guardan

Mientras no elijas un lugar, el inicio y **Ajustes** avisan de que no hay ninguno. Las copias se siguen haciendo, pero en el mismo disco que los datos: una avería se llevaría las dos cosas. Elige un disco externo o una carpeta que se copie sola a la nube:

![Aviso en Ajustes cuando no hay ningún lugar elegido para las copias](/wiki/backup-sin-carpeta-ajustes.png)

La primera vez, en el ordenador donde funciona MotorOps:

1. Abre en el Explorador de archivos la carpeta del programa. **Ajustes › Copias de seguridad** dice cuál es y te deja copiar la ruta.
2. Haz doble clic en el archivo **Elegir carpeta de copias**.
3. Elige la carpeta en la ventana que se abre.

A partir de entonces, en ese mismo ordenador, **Ajustes** tiene un botón, **Cambiar de carpeta**, que abre esa ventana. Desde el móvil u otro ordenador no sale: la carpeta es la del ordenador donde funciona el programa, y una página web no puede ver sus discos. Para tener solo el botón, sin elegir todavía, ejecuta `pnpm backup:folder --connect`.

Las copias que ya había se copian a la carpeta nueva y se hace una para comprobar que funciona. Si falla, se queda la carpeta de antes. En unos segundos, **Ajustes** enseña la elegida. No sirve una carpeta de red; en Linux o Mac se elige con `pnpm backup:folder /ruta/de/la/carpeta`.

Las copias llevan todos los datos de tus clientes y no van cifradas: guárdalas donde no las pueda abrir cualquiera. Guarda aparte, además, el archivo `.env`, que no va en la copia.

### Hacer una ahora o recuperar una

- `pnpm backup:now` hace una copia en ese momento, por ejemplo antes de actualizar.
- `pnpm backup:restore` enseña las que hay. `pnpm backup:restore latest`, o con el nombre de una, la recupera en **una base nueva**: la que está en uso no se toca. Al terminar dice qué hay que cambiar en `.env` para trabajar con ella, y volver atrás es deshacer ese cambio.

Al recuperar una copia se pierde lo que se haya hecho después de ella, como mucho un día.

## Ofrecer el segundo factor

Hace falta una clave en el archivo `.env`, un texto largo al azar, y repetir `pnpm app:up`:

```
TOTP_SECRET_KEY=
```

No la cambies ni la pierdas: quien tenga el segundo factor activado solo podría entrar con un código de recuperación.

Si alguien se queda fuera y ningún administrador puede quitárselo (es el único, o usa la cuenta en varios talleres), se hace en la base de datos, después de comprobar que es quien dice ser:

```
docker exec motorops-postgres-1 psql -U motorops -d motorops -c "DELETE FROM \"TwoFactor\" WHERE \"userId\" = (SELECT id FROM \"User\" WHERE email = 'persona@taller.es')"
```

## Enviar los correos de verdad

De partida ningún correo sale: se quedan en una bandeja de pruebas del propio equipo, `http://localhost:8025`. Para que lleguen a los clientes, pon en el archivo `.env` los datos que da tu proveedor de correo y repite `pnpm app:up`:

```
APP_SMTP_HOST=smtp.tuproveedor.es
APP_SMTP_PORT=587
SMTP_USER=
SMTP_PASSWORD=
MAIL_FROM=Tu taller <avisos@tutaller.es>
```

La conexión va siempre cifrada: si el servidor no lo admite, el correo no se envía. **Antes de cambiarlo, revisa los clientes que tengas dados de alta**, porque a partir de ese momento los avisos les llegan de verdad.

## Si el servidor se cae

Con un solo servidor, mientras esté caído nadie puede usar el ERP: no hay una copia local a la que cambiarse a trabajar y luego "fusionar". Esto es a propósito, no una limitación pendiente de resolver, porque **fusionar dos bases que han evolucionado por separado es, en este ERP, más peligroso que quedarse parado un rato**:

- **Las facturas de VeriFactu forman una cadena**, cada una enlazada a la anterior por una huella. Si en la copia local y en la de la nube se emiten facturas distintas mientras están separadas, al final hay dos cadenas que no se pueden intercalar sin romper los números de serie o la propia cadena de huellas.
- **El NIF de un cliente o un proveedor, el código de un trabajador o una matrícula son únicos por taller.** Si en las dos copias se da de alta el mismo NIF con datos distintos, no hay una forma automática de decidir cuál es la buena.
- **El stock se calcula sumando movimientos.** Si en ambas copias se reserva o se consume el mismo recambio, fusionar duplicaría movimientos o dejaría el saldo mal, y el saldo de stock es justo lo que nunca se debe tocar a mano.

Por eso la recomendación, y lo que trae este proyecto por defecto, es:

1. **Un único servidor con copias de seguridad automáticas** (lo de arriba), que cubre el caso normal: un fallo de disco, un borrado por error, una avería.
2. **Si se quiere reducir el tiempo sin servicio ante una caída del servidor**, el camino es una **réplica de respaldo** (standby), no una copia independiente: un segundo PostgreSQL que recibe en tiempo real los cambios del primero (replicación en flujo de PostgreSQL) y que se puede ascender a servidor principal en minutos si el primero falla. Mientras es solo réplica, no acepta escrituras por sí misma, así que nunca diverge del original: cuando se asciende, sigue habiendo una única cadena de datos, no dos para fusionar después.
3. **Mientras no haya servidor ni réplica disponibles**, lo más seguro es anotar el trabajo en papel o en una hoja aparte y cargarlo en el ERP en cuanto vuelva, en vez de trabajar contra una copia suelta de la base de datos.

Si en el futuro se quiere montar esa réplica de respaldo, es un cambio de infraestructura (configurar PostgreSQL en modo réplica) que no toca el código de la aplicación.

## Usar MotorOps desde el móvil

La aplicación solo escucha en el propio ordenador, y el navegador del móvil solo da la cámara en una dirección `https`. Con [Tailscale](https://tailscale.com/docs/features/tailscale-serve), una red privada entre tus dispositivos, se consiguen las dos cosas sin abrir nada a internet:

1. Instala Tailscale en el ordenador y en el móvil, con la misma cuenta.
2. En el ordenador, ejecuta `tailscale serve --bg 3000`. Enseña una dirección como `https://mi-pc.mi-red.ts.net`.
3. Añade esa dirección al `.env`: `EXTRA_WEB_ORIGINS=https://mi-pc.mi-red.ts.net`. Sin esto, la web se abre pero no deja entrar.
4. Ejecuta `pnpm app:up` y abre la dirección en el móvil.

El ordenador tiene que estar encendido. No uses `tailscale funnel`, que publica la dirección en internet. Para apagarlo, `tailscale serve off`.

Desde esa dirección, todos los móviles cuentan como un mismo equipo en el límite de intentos de inicio de sesión.
