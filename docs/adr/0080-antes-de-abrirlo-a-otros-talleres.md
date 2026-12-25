# ADR 0080: seguridad antes de abrirlo a otros talleres

**Castellano** · [English](../en/adr/0080-antes-de-abrirlo-a-otros-talleres.md)

Fecha: 2026-12-25. Estado: aceptada.

## Contexto

La auditoría (`docs/auditoria-seguridad.md`) dejó pendientes varias mejoras que no eran fallos con un solo taller en su propio equipo, pero sí conviene tener antes de abrir la aplicación a otros. Tenían que hacerse sin servicios nuevos ni cuentas externas y sin estorbar a quien la usa en `http://localhost`.

## Decisión

- **CSP de la web** (`apps/web/next.config.ts`): solo se carga y se envía a la propia web. Un script ajeno no se descarga y uno colado no puede mandar datos fuera con `fetch`, imágenes o formularios. **Se siguen admitiendo scripts en línea**: Next envía los suyos así y, con páginas que se preparan al compilar (`cacheComponents`), no puede ponerles un número de un solo uso. Quitar esa excepción obligaría a generar entera cada página en cada visita.
- **Cabeceras de la API** (`src/setup.ts`): nada de lo que devuelve ejecuta scripts ni se incrusta en otra web, y no dice con qué está hecha. Sin `helmet`: son cuatro cabeceras.
- **Sin HSTS ni `upgrade-insecure-requests`:** romperían el uso por `http`. Al ponerla en internet, HSTS va en el proxy que lleve el certificado.
- **Límites de peticiones compartidos** (`src/throttler-redis.ts`): los contadores van a Redis, que ya estaba, así que valen para todos los servidores y sobreviven a un reinicio. Si Redis falla, cada servidor cuenta en su memoria. En desarrollo y en las pruebas siguen en memoria.
- **Límite por cuenta venga de donde venga:** además de los 5 intentos cada 15 minutos por email e IP, 50 por hora por email. Un tercero puede gastarlos para que esa persona no entre durante un rato; las sesiones abiertas siguen y por eso el límite es alto.
- **Correo cifrado:** con `SMTP_USER` y `SMTP_PASSWORD` la conexión exige TLS 1.2 o más; si el servidor no cifra, no se envía. Sin usuario sigue siendo Mailpit.
- **El enlace del presupuesto caduca para verlo** 90 días después de vencer o de contestarse, con sus fotos y su logo.
- **Contenedores sin root**, sin permisos del núcleo y con versiones exactas de todas las imágenes.

## Consecuencias

- Las versiones de las imágenes no se actualizan solas: hay que subirlas a mano en `Dockerfile`, `infra/*.yml` y `package.json` (`backup:test`).
- El enlace del presupuesto se guarda tal cual y no solo su huella, porque el taller necesita volver a copiarlo. Quien pueda leer la base ya puede leer el presupuesto.
- El servicio de copias sigue arrancando como root dentro de su contenedor: lo necesita para levantar el PostgreSQL con el que comprueba cada copia.
- La imagen lleva dependencias de desarrollo (la CLI de Prisma y `tsx`), que usa para migrar y para la demo.
- Nada de esto sustituye a HTTPS: para abrirla fuera del equipo hace falta un proxy con certificado delante.
