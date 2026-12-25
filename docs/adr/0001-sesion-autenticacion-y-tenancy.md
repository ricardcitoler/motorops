# ADR 0001: Sesión, autenticación y aislamiento entre talleres

**Castellano** · [English](../en/adr/0001-sesion-autenticacion-y-tenancy.md)

Estado: aceptada (fase 1, diciembre de 2026).

## Contexto

La especificación pide sesión segura con cookie HttpOnly/SameSite, contraseñas con Argon2id, protección CSRF, RBAC por acción y que el tenant salga siempre de la sesión, nunca del cliente.

## Decisión

- **Paquetes oficiales de Nest 12**: `@nestjs/authentication` (sesiones, hash de contraseñas, CSRF de la cookie) y `@nestjs/authorization` (políticas, denegación por defecto). Se descarta escribir guards propios: los oficiales ya cubren fijación de sesión, login CSRF, rotación y tiempos constantes.
- **Sesión en servidor** guardada en PostgreSQL (tabla `sessions`, `PrismaSessionStore`). La cookie `__Host-sid` es `HttpOnly`, `Secure` y `SameSite=Lax`; en la base solo se guarda el SHA-256 del token. Caducidad absoluta 14 días, por inactividad 12 horas.
- **Contraseñas con scrypt** (el `PasswordHasher` del paquete, parámetros OWASP: N=2^17, r=8, p=1), no Argon2id. Ambos son funciones memory-hard recomendadas por OWASP; scrypt evita una dependencia nativa y el paquete migra hashes al cambiar parámetros (`needsRehash`). Revisable si se exige Argon2id.
- **Taller activo en la sesión**: `metadata.organizationId`, fijado al hacer login y cambiado con `POST /auth/organization`, que rota el token. En cada petición `SessionAuth.validate()` vuelve a comprobar que el usuario y su membresía en ese taller siguen activos; si no, la sesión deja de valer al momento.
- **Aislamiento**: los servicios leen el taller de `AuthenticationContext` y filtran todas las consultas por él. Los accesos por id usan la clave compuesta `(organizationId, id)`, así que un id de otro taller da 404 igual que uno inexistente. Las tablas de negocio exponen `@@unique([organizationId, id])` para que las relaciones futuras usen FKs compuestas.
- **Roles** (`ADMIN`, `RECEPTION`, `WORKSHOP_MANAGER`, `MECHANIC`, `ACCOUNTING`) por membresía. La tabla de permisos vive en `packages/shared` (`PERMISSIONS`) y la usan las políticas de la API y la web, que solo oculta: decide siempre la API.
- **Web**: el navegador habla con la API por un rewrite de Next (`/api/v1/*`), mismo origen, así que la cookie es de primera parte. Los Server Components reenvían la cookie a la API para leer.
- **CSRF**: `SameSite=Lax`, el paquete ignora la cookie en escrituras de otro origen y `app.enableCsrfProtection()` rechaza escrituras cruzadas en todas las rutas. Origen de confianza: `WEB_ORIGIN`.
- **Límite de intentos**: `@nestjs/throttler` por IP (300/min) y por email+IP en login (5 cada 15 min).

## Consecuencias y pendientes

- Los contadores del throttler están en memoria: con más de una instancia hay que moverlos a Redis.
- Falta auditar inicios de sesión (`AuthenticationEvents`) en `AuditEvent`, recuperación de contraseña y gestión de usuarios desde la UI.
- No se afirma cumplimiento normativo.
