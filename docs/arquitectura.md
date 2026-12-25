# Arquitectura

**Castellano** · [English](en/arquitectura.md)

Monolito modular en un monorepo pnpm. Una sola base PostgreSQL con aislamiento por taller (`organizationId` en cada fila, tomado de la sesión), Redis para la cola y los contadores del límite de peticiones, y Mailpit como servidor de correo de pruebas.

```mermaid
flowchart LR
  subgraph Navegador
    UI[Páginas de Next.js]
  end
  subgraph web["apps/web · Next.js 16"]
    RSC[Server Components<br/>lecturas con la cookie]
    RW[Rewrite /api/v1 → API<br/>escrituras desde el navegador]
  end
  subgraph api["apps/api · NestJS 12"]
    AUTH[Sesión en PostgreSQL<br/>cookie __Host-sid · CSRF · throttling]
    POL[Políticas por rol<br/>ruta sin @Can = denegada]
    MOD[Módulos: clientes, vehículos, agenda, OT,<br/>tiempos, inventario, facturación, informes]
  end
  subgraph worker["apps/worker"]
    RELAY[Relay de la outbox<br/>cada 2 s]
    SEND[Envío SMTP con reintentos]
  end
  PG[(PostgreSQL 18<br/>restricciones, triggers, EXCLUDE)]
  RD[(Redis · BullMQ)]
  MP[Mailpit]

  UI --> RSC
  UI --> RW
  RSC --> AUTH
  RW --> AUTH
  AUTH --> POL --> MOD --> PG
  RELAY -- MessageDelivery PENDING --> PG
  RELAY --> RD --> SEND
  SEND --> MP
  SEND -- SENT / FAILED --> PG
```

## Reglas que condicionan el diseño

- **Tenant desde la sesión.** El cliente nunca elige el taller de una consulta; los servicios filtran por `organizationId` y usan claves compuestas, así que un id de otro taller da 404.
- **Permisos en un único sitio.** `PERMISSIONS` (`packages/shared`) lo usan la API para autorizar y la web para no pintar acciones imposibles; la API vuelve a comprobar siempre permiso y estado.
- **El histórico no se edita.** Movimientos de stock, transiciones de OT y facturas emitidas son inmutables; las correcciones de tiempo y las operaciones críticas dejan `AuditEvent` con actor, motivo y valores.
- **Concurrencia en la base.** Numeración, saldos de stock, cobros y sesiones de trabajo se protegen con transacciones, bloqueos de fila y restricciones de PostgreSQL, no con comprobaciones previas en código.
- **Idempotencia.** Las operaciones no repetibles (movimientos de stock, cobros) llevan una clave que genera la web; los emails, una clave única por evento y destinatario.

Decisiones detalladas: [ADR](adr/). Contrato de la API: [openapi.json](openapi.json) (también en `/api/docs`).
