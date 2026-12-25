# Seguridad

**Castellano** · [English](en/seguridad.md)

## Controles

| Riesgo | Control | Dónde |
| --- | --- | --- |
| Acceso entre talleres | Tenant de la sesión; consultas con `organizationId` y claves compuestas; un id ajeno da 404 | servicios de `apps/api/src/*`, tests e2e "otro taller" en cada módulo |
| Permisos por rol | Política por acción (`@Can`); una ruta sin política queda denegada; el mecánico solo ve sus OT, fichajes y sesiones | `PERMISSIONS`, `*.policy.ts`, `workOrderScope()` |
| Coste salarial y márgenes | Solo `employees.viewCost` ve coste/hora y margen; coste de recambios solo `inventory.viewCost` | DTO recortados en la API, no solo en la web |
| Sesión | Cookie `__Host-sid` (HttpOnly, Secure, SameSite), sesión en PostgreSQL con caducidad absoluta e inactividad | `@nestjs/authentication` |
| CSRF | Comprobación de origen en peticiones con cookie | `enableCsrfProtection` en `setup.ts` |
| Fuerza bruta | Límite por usuario con sesión y por IP en lo público (acceso, contraseñas, enlaces), y en el login y la recuperación, además, por cuenta y sitio (5 cada 15 min) y por cuenta en total (50 por hora), decidido por el método del controlador y no por la URL. Los contadores van en Redis, comunes a todos los servidores | `HttpThrottlerGuard` (`app.module.ts`), `throttler-redis.ts`, `auth.controller.ts`, `test/security.e2e-spec.ts` |
| Contraseñas y accesos | Una contraseña nueva, la ponga quien la ponga, cierra las sesiones y anula las claves MCP y los enlaces de recuperación; la propia solo se cambia con la actual. Quien ya tiene cuenta en otro taller confirma el acceso desde su correo y con una contraseña distinta; hasta entonces no entra ni se ve su nombre | `revokeCredentials` (`auth/credentials.ts`), `memberships.service.ts` |
| Contraseña robada | Segundo factor voluntario (TOTP) con códigos de recuperación, un uso por código y bloqueo por cuenta a los cinco fallos; correo al dueño al cambiar la contraseña, al tocar el segundo factor o al usar un código de recuperación | `auth/two-factor.service.ts`, `account-notices.ts` (worker), ADR 0024 |
| Firmas en imagen | PNG comprobado entero antes de guardarlo (formato, dimensiones, tamaño descomprimido y filtros) | `isUsableSignature` (`work-orders/signature-image.ts`) |
| Datos inválidos | Esquemas Zod en cuerpo y query, `ParseUUIDPipe`, paginación con máximo 100 | `packages/shared` |
| Repeticiones | Claves de idempotencia en stock y cobros; clave única por evento en emails | ADR 0005 y 0006 |
| Asistente de IA y MCP | Herramientas cerradas sobre los mismos servicios y permisos que las pantallas; las altas y ediciones solo se proponen y las guarda la persona desde la web (ADR 0021); apagado por defecto; clave del proveedor cifrada; claves de MCP con huella, caducidad y una sola ruta; conversaciones privadas, y en las compartidas cada uno ve solo lo que permite su rol; respuestas sin imágenes ni enlaces externos | ADR 0018, `assistant/`, `test/assistant.e2e-spec.ts` |
| Trazabilidad | `AuditEvent` en accesos y roles, correcciones de tiempo, regularizaciones, aceptaciones, emisiones, rectificaciones, cobros y reenvíos; vista solo para administración | `/auditoria` |
| Pérdida de datos | Copia diaria que solo cuenta si se ha podido restaurar en una base aparte; las 30 últimas buenas; aviso si pasan 48 horas sin ninguna. No van cifradas y hasta que se elige carpeta (`pnpm backup:folder`) quedan en el mismo equipo, con un aviso en el inicio | `infra/backup.sh`, ADR 0023 |
| Navegador | CSP: solo se carga y se envía a la propia web, sin incrustar en otras; en la API, ningún script; `nosniff`, `Referrer-Policy: same-origin`. Admite scripts en línea, que Next necesita | `apps/web/next.config.ts`, `setup.ts`, `e2e/csp.spec.ts`, ADR 0080 |
| Enlace del presupuesto | 256 bits al azar; se puede contestar mientras no caduca y ver hasta 90 días después | `openLink` (`billing/quotes.service.ts`) |
| Correo | Con usuario, TLS 1.2 o más o no se envía | `apps/worker/src/smtp.ts` |
| Contenedores | Sin root ni permisos del núcleo, sin poder ganarlos, y versiones exactas | `Dockerfile`, `infra/*.yml` |

## Revisión de la fase 6 (17/12/2026)

Revisión de código centrada en aislamiento entre talleres, autorización, sesión y CSRF, validación, exposición de costes, PDF y email.

- Las 80 rutas de la API tienen política. Las consultas que buscan solo por `id` comprueban el taller antes de usar la fila.
- Los endpoints nuevos (informes, auditoría y seguimiento de emails) tienen tests de acceso desde otro taller y por rol.
- No se ha encontrado ninguna vulnerabilidad confirmada.
- **Se ha añadido:** cabeceras de seguridad en la web.
- **Dependencias:** `pnpm audit --prod` avisa de un ReDoS en `effect` (GHSA-7589-6fvf-x4pw). Llega a través del CLI de configuración de Prisma, no del servidor, y no procesa datos de usuarios. Se resolverá al actualizar Prisma.

## Auditoría del 24/12/2026

Revisión de lo añadido desde la del 17/12: seis fallos reproducidos y corregidos, ninguno crítico, y un punto abierto (número de WhatsApp). Detalle en [auditoria-seguridad.md](auditoria-seguridad.md).

## Límites conocidos de la demo

- **WhatsApp:** el token es del servidor y cada taller escribe su número, así que uno podría poner el de otro. Hay que resolverlo antes de activarlo.

- **Infraestructura local:** Redis y Mailpit no tienen autenticación. En un entorno real irían en red privada con credenciales gestionadas.
- **CSP:** admite scripts en línea (`'unsafe-inline'`), así que frena la carga y la salida de datos, no un script ya colado en la página.
- **HTTPS:** la aplicación no lo pone; para abrirla fuera del equipo hace falta un proxy con certificado delante.
- **Normativa:** sin revisión legal ni fiscal. No afirma cumplir normativa de protección de datos, facturación o registro horario.
