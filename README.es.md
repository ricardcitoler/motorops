<div align="center">

# MotorOps

[English](README.md) · **Castellano**

**El taller mecánico entero en una sola aplicación:** de la cita a la factura cobrada, con recambios, fichajes, maquinaria y avisos al cliente.

![Next.js 16](https://img.shields.io/badge/Next.js_16-111111?logo=nextdotjs&logoColor=white)
![NestJS 12](https://img.shields.io/badge/NestJS_12-E0234E?logo=nestjs&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)
![PostgreSQL 18](https://img.shields.io/badge/PostgreSQL_18-4169E1?logo=postgresql&logoColor=white)
![Prisma 7](https://img.shields.io/badge/Prisma_7-2D3748?logo=prisma&logoColor=white)
![Redis](https://img.shields.io/badge/BullMQ_·_Redis-DC382D?logo=redis&logoColor=white)
![Playwright](https://img.shields.io/badge/Playwright-2EAD33?logo=playwright&logoColor=white)

[Recorrido](#recorrido) · [Qué hace](#qué-hace) · [Cómo está hecho](#cómo-está-hecho) · [Pruébalo](#pruébalo) · [Documentación](docs/README.md)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/readme/inicio-oscuro.webp">
  <img src="docs/readme/inicio.webp" alt="Inicio de MotorOps: órdenes abiertas, entregas de hoy, llamadas por hacer y ofertas por seguir" width="100%">
</picture>

</div>

> [!NOTE]
> Proyecto de portfolio Full Stack. Todos los clientes, matrículas e importes que ves son **ficticios**, y no presupone cumplimiento normativo (fiscal, protección de datos ni registro horario).

## Recorrido

![Recorrido por MotorOps: inicio, tablero de órdenes, ficha de una orden, agenda, analítica, buscador y tema oscuro](docs/readme/recorrido.webp)

<div align="center"><sub>La aplicación real, con los datos de demostración. <a href="docs/readme/recorrido.mp4">Verlo en vídeo, con más calidad</a>.</sub></div>

## Qué hace

### En el taller

Cada orden de trabajo avanza por una máquina de estados con historial: diagnóstico, aprobación del cliente, reparación, revisión y entrega. El tablero enseña de un vistazo qué está parado y por qué.

| Tablero de órdenes | Ficha de una orden |
| --- | --- |
| ![Tablero de órdenes por estado](docs/readme/tablero.webp) | ![Ficha de una orden con sus pasos, tareas y firmas](docs/readme/orden.webp) |
| **Agenda por elevador o mecánico** | **Inventario** |
| ![Agenda semanal con citas pedidas por internet](docs/readme/agenda.webp) | ![Inventario con stock bajo mínimo](docs/readme/inventario.webp) |
| **Flota de maquinaria** | **Analítica** |
| ![Flota de carretillas con contratos y mantenimientos](docs/readme/flota.webp) | ![Gráficos de facturación y clientes](docs/readme/analitica.webp) |

### En el móvil

El cliente pide cita y acepta su presupuesto desde un enlace, sin crear una cuenta. El mecánico ficha y marca en qué trabaja desde el suyo, también si se corta la conexión.

| Pedir cita | Jornada del mecánico | Presupuesto del cliente |
| --- | --- | --- |
| ![Página para pedir cita por internet](docs/readme/movil-cita.webp) | ![Fichaje y trabajos del mecánico](docs/readme/movil-jornada.webp) | ![Presupuesto con el estado del vehículo](docs/readme/movil-presupuesto.webp) |

### Todo lo demás

- **Facturación:** presupuestos con versiones, numeración sin huecos, facturas inmutables con PDF, rectificativas, cobros parciales, registro VeriFactu encadenado y Facturae sin firmar. Nada se envía a la AEAT.
- **Compras:** pedidos a proveedor, albaranes, devoluciones, facturas recibidas y lectura de códigos de barras con la cámara.
- **Tiempos:** la presencia va separada del tiempo imputado a cada orden. Vacaciones, festivos y correcciones con su motivo.
- **Maquinaria:** alquiler, venta, renting y leasing, mantenimiento por fecha o por horas, entregas y devoluciones firmadas, y revisión periódica.
- **Avisos al cliente:** por email o WhatsApp, con plantillas, consentimiento y recordatorios de cita, ITV y revisión.
- **Roles:** seis de serie y los que cree cada taller. Cada pantalla y cada dato se recorta según sus permisos.
- **Asistente de IA (opcional):** consulta los datos con los permisos de quien pregunta, solo propone cambios y sus cifras se comprueban antes de enseñarlas. También hay un servidor MCP.
- **Castellano, catalán e inglés**, tema claro y oscuro, y tamaño de texto ajustable.

Una factura generada: [factura-ejemplo.pdf](docs/capturas/factura-ejemplo.pdf).

### Y cuando algo falla

<img src="docs/readme/engranajes.webp" alt="La rueda que falta se coloca en su eje y el banco de engranajes arranca" width="420" align="right">

Las páginas de error son una avería de taller. Si una página no existe, a la máquina le falta una rueda: tócala y arranca. Si el servidor no responde, está desenchufada y la página vuelve sola cuando contesta.

El dibujo es SVG isométrico hecho con código, sin imágenes ni librerías 3D, y solo se descarga cuando hace falta. Usa el kit [Anatomy](apps/web/src/lib/mechanism/iso-kit.ts) (licencia MIT).

<br clear="right">

## Cómo está hecho

```mermaid
flowchart LR
  B[Navegador] --> W["<b>web</b><br/>Next.js 16"]
  W -->|"/api/v1"| A["<b>api</b><br/>NestJS 12"]
  A --> P[("PostgreSQL 18<br/>restricciones y triggers")]
  P -->|outbox| K["<b>worker</b><br/>BullMQ 6"]
  K --> R[(Redis)]
  K --> M[Email y WhatsApp]
```

| Parte | Tecnología |
| --- | --- |
| Web | Next.js 16 (App Router, Server Components), React 19, Tailwind 4, shadcn/ui |
| API | NestJS 12 (ESM), sesión en PostgreSQL, políticas por permiso, Zod, OpenAPI |
| Worker | BullMQ 6 sobre Redis, nodemailer, Mailpit en desarrollo |
| Datos | PostgreSQL 18 con Prisma 7; restricciones, triggers y `EXCLUDE` escritos en SQL |
| Pruebas | Unas 500, con Vitest y Supertest contra la base real y Playwright de extremo a extremo |

Es un monolito modular en un monorepo pnpm. Para saber más: [arquitectura](docs/arquitectura.md), [modelo de datos](docs/erd.md), [seguridad](docs/seguridad.md), [decisiones de diseño (ADR)](docs/adr/) y [OpenAPI](docs/openapi.json).

### Reglas críticas y dónde se garantizan

Siempre que se puede, lo que no debe pasar lo impide la propia base de datos y no solo el código.

| Regla | Garantía | Test |
| --- | --- | --- |
| Un taller no ve ni toca datos de otro | Tenant de la sesión y claves compuestas `(organizationId, id)` | casos "otro taller" en cada `apps/api/test/*.e2e-spec.ts` |
| Dos inicios simultáneos de sesión de trabajo: solo uno | Índice único parcial y `EXCLUDE` | `time.e2e-spec.ts` |
| Dos reservas no superan el disponible; repetir no duplica | `UPDATE` atómico, `CHECK` y clave de idempotencia | `inventory.e2e-spec.ts` |
| Numeración sin duplicados; factura emitida inmutable | Contador por serie en la transacción y trigger | `billing.e2e-spec.ts` |
| Importes exactos | Aritmética con `BigInt` y `Decimal`, nunca float | `apps/api/src/billing/totals.spec.ts` |
| Un fallo de SMTP reintenta y el error final queda visible | Outbox con estados e intentos | `apps/worker/src/email.test.ts` |
| Flujo completo: cliente → OT → presupuesto → trabajo → consumo → factura PDF → email → cobro | | `e2e/billing.spec.ts` |

## Pruébalo

Levanta todo (base, Redis, Mailpit, migraciones y seed, API, worker y web) con datos ficticios:

```bash
docker compose -f infra/docker-compose.demo.yml up --build
```

Web en http://localhost:3000 y correos en http://localhost:8025. Si esos puertos están ocupados, cámbialos con `DEMO_WEB_PORT` y `DEMO_MAIL_PORT`. Las credenciales del archivo son solo para la demo local.

<details>
<summary><b>Cuentas de demostración</b></summary>

Tras `pnpm db:seed`, todas con la contraseña de `SEED_PASSWORD` (por defecto `motorops-demo`). Datos ficticios.

| Email | Taller | Rol |
| --- | --- | --- |
| admin@norte.motorops.test | Taller Demo Norte | Administrador |
| recepcion@norte.motorops.test | Taller Demo Norte | Recepción |
| jefe@norte.motorops.test | Taller Demo Norte | Jefe de taller |
| mecanico@norte.motorops.test | Taller Demo Norte | Mecánico |
| administracion@norte.motorops.test | Taller Demo Norte | Administración |
| comercial@norte.motorops.test | Taller Demo Norte | Comercial |
| admin@sur.motorops.test | Taller Demo Sur | Administrador |
| recepcion@sur.motorops.test | Taller Demo Sur | Recepción |
| gerente@motorops.test | Ambos | Administrador (Norte) y Administrador (Sur) |

</details>

<details>
<summary><b>Desarrollo en local</b></summary>

Requisitos: Node 24+, pnpm 10 y Docker Desktop.

```bash
cp .env.example .env
pnpm install
pnpm infra:up      # PostgreSQL (5433), Redis (6379), Mailpit (UI en http://localhost:8025)
pnpm db:migrate
pnpm db:seed       # talleres ficticios "Taller Demo Norte" y "Taller Demo Sur" con citas, OT, turnos, stock bajo y presupuestos
pnpm dev           # web http://localhost:3000 · API http://localhost:3001/api/v1 · Swagger /api/docs
```

Comprobaciones: `pnpm build`, `pnpm lint`, `pnpm test`, `pnpm --filter api test:e2e` y `pnpm test:e2e` (Playwright, que arranca la web, la API y el worker si no están levantados).

</details>

<details>
<summary><b>Tenerla siempre abierta en tu PC</b></summary>

`pnpm dev` se reinicia cada vez que cambia el código. Para usar la aplicación sin cortes hay una versión compilada en contenedores, con la misma base de datos y el mismo `.env`:

```bash
pnpm app:up        # compila y arranca (o actualiza) web, API y worker en los puertos 3000 y 3001; aplica las migraciones
pnpm app:down      # la para, para usar `pnpm dev` o los tests en esos puertos
```

Hace además una copia de seguridad al día, comprobada restaurándola aparte, en la carpeta que se elija con `pnpm backup:folder` o con doble clic en `Elegir carpeta de copias.cmd` (mientras no haya ninguna, en `backups`, y la aplicación lo avisa): `pnpm backup:now` hace una en el momento y `pnpm backup:restore` recupera otra en una base nueva ([ADR 0023](docs/adr/0023-copias-de-seguridad-comprobadas.md)).

Sigue en marcha al cerrar la terminal y vuelve a arrancar con Docker Desktop. No enseña los cambios del código hasta el siguiente `pnpm app:up`, y no publica Swagger.

</details>

## Límites de la demo

- **Correos:** van a Mailpit y nunca a destinatarios reales. WhatsApp y Google Calendar solo se ofrecen si se configuran sus claves.
- **Infraestructura:** Redis y Mailpit no tienen autenticación y solo se usan dentro del equipo.
- **Fiscal:** los registros VeriFactu y las facturas Facturae se generan para enseñar el formato. No se firman ni se envían.
