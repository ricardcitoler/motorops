<div align="center">

# MotorOps

**English** · [Castellano](README.es.md)

**The whole garage in a single application:** from the appointment to the paid invoice, with parts, time tracking, machinery and customer notices.

![Next.js 16](https://img.shields.io/badge/Next.js_16-111111?logo=nextdotjs&logoColor=white)
![NestJS 12](https://img.shields.io/badge/NestJS_12-E0234E?logo=nestjs&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)
![PostgreSQL 18](https://img.shields.io/badge/PostgreSQL_18-4169E1?logo=postgresql&logoColor=white)
![Prisma 7](https://img.shields.io/badge/Prisma_7-2D3748?logo=prisma&logoColor=white)
![Redis](https://img.shields.io/badge/BullMQ_·_Redis-DC382D?logo=redis&logoColor=white)
![Playwright](https://img.shields.io/badge/Playwright-2EAD33?logo=playwright&logoColor=white)

[Tour](#tour) · [What it does](#what-it-does) · [How it is built](#how-it-is-built) · [Try it](#try-it) · [Documentation](docs/en/README.md)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/readme/inicio-oscuro.webp">
  <img src="docs/readme/inicio.webp" alt="MotorOps home page: open work orders, today's deliveries, calls to make and offers to follow up" width="100%">
</picture>

</div>

> [!NOTE]
> Full-stack portfolio project. Every customer, number plate and amount you see is **fictional**, and it makes no claim of regulatory compliance (tax, data protection or working-time records). The interface comes in English, Spanish and Catalan; the screenshots show it in Spanish.

## Tour

![Tour of MotorOps: home page, work order board, a work order, calendar, analytics, search and dark theme](docs/readme/recorrido.webp)

<div align="center"><sub>The real application, with the demo data. <a href="docs/readme/recorrido.mp4">Watch it as a video, in higher quality</a>.</sub></div>

## What it does

### In the workshop

Each work order moves through a state machine that keeps its history: diagnosis, customer approval, repair, quality check and delivery. The board shows at a glance what is stuck and why.

| Work order board | A work order |
| --- | --- |
| ![Work order board by status](docs/readme/tablero.webp) | ![A work order with its steps, tasks and signatures](docs/readme/orden.webp) |
| **Calendar by lift or mechanic** | **Inventory** |
| ![Weekly calendar with appointments requested online](docs/readme/agenda.webp) | ![Inventory with stock below its minimum](docs/readme/inventario.webp) |
| **Machinery fleet** | **Analytics** |
| ![Forklift fleet with contracts and services](docs/readme/flota.webp) | ![Revenue and customer charts](docs/readme/analitica.webp) |

### On the phone

Customers book an appointment and accept their quote from a link, without creating an account. Mechanics clock in and mark what they are working on from their own phone, even if the connection drops.

| Booking an appointment | The mechanic's day | The customer's quote |
| --- | --- | --- |
| ![Online booking page](docs/readme/movil-cita.webp) | ![The mechanic's attendance and jobs](docs/readme/movil-jornada.webp) | ![Quote with the condition of the vehicle](docs/readme/movil-presupuesto.webp) |

### Everything else

- **Billing:** versioned quotes, gapless numbering, immutable invoices with their PDF, corrective invoices, partial payments, chained VeriFactu records (the Spanish anti-fraud invoicing format) and unsigned Facturae. Nothing is sent to the tax agency.
- **Purchasing:** supplier orders, delivery notes, returns, supplier invoices and barcode scanning with the camera.
- **Time:** attendance is kept apart from the time booked to each work order. Holidays, closing days and corrections with their reason.
- **Machinery:** rental, sale, contract hire and leasing, servicing by date or by hours, signed handovers and returns, and periodic inspections.
- **Customer notices:** by email or WhatsApp, with templates, consent and reminders for appointments, the ITV roadworthiness inspection and servicing.
- **Roles:** six built in, plus the ones each workshop creates. Every screen and every figure is trimmed to its permissions.
- **AI assistant (optional):** it queries the data with the permissions of whoever is asking, only proposes changes, and its figures are checked before they are shown. There is an MCP server too.
- **English, Spanish and Catalan**, light and dark themes, and adjustable text size.

An invoice it generated: [factura-ejemplo.pdf](docs/capturas/factura-ejemplo.pdf).

### And when something breaks

<img src="docs/readme/engranajes.webp" alt="The missing gear drops onto its shaft and the gear bench starts turning" width="420" align="right">

The error pages are a workshop breakdown. If a page does not exist, the machine is missing a gear: tap it and it starts. If the server does not answer, it is unplugged, and the page comes back by itself when it replies.

The drawing is isometric SVG made in code, with no images or 3D libraries, and it is only downloaded when needed. It uses the [Anatomy](apps/web/src/lib/mechanism/iso-kit.ts) kit (MIT licence).

<br clear="right">

## How it is built

```mermaid
flowchart LR
  B[Browser] --> W["<b>web</b><br/>Next.js 16"]
  W -->|"/api/v1"| A["<b>api</b><br/>NestJS 12"]
  A --> P[("PostgreSQL 18<br/>constraints and triggers")]
  P -->|outbox| K["<b>worker</b><br/>BullMQ 6"]
  K --> R[(Redis)]
  K --> M[Email and WhatsApp]
```

| Part | Technology |
| --- | --- |
| Web | Next.js 16 (App Router, Server Components), React 19, Tailwind 4, shadcn/ui |
| API | NestJS 12 (ESM), sessions in PostgreSQL, per-permission policies, Zod, OpenAPI |
| Worker | BullMQ 6 on Redis, nodemailer, Mailpit in development |
| Data | PostgreSQL 18 with Prisma 7; constraints, triggers and `EXCLUDE` written in SQL |
| Tests | About 500, with Vitest and Supertest against the real database and Playwright end to end |

It is a modular monolith in a pnpm monorepo. To find out more: [architecture](docs/en/arquitectura.md), [data model](docs/en/erd.md), [security](docs/en/seguridad.md), [design decisions (ADR)](docs/en/adr/) and [OpenAPI](docs/openapi.json).

### Critical rules and where they are guaranteed

Whenever possible, what must not happen is prevented by the database itself and not only by the code.

| Rule | Guarantee | Test |
| --- | --- | --- |
| A workshop neither sees nor touches another's data | Tenant taken from the session and composite keys `(organizationId, id)` | "another workshop" cases in each `apps/api/test/*.e2e-spec.ts` |
| Two simultaneous starts of a work session: only one | Partial unique index and `EXCLUDE` | `time.e2e-spec.ts` |
| Two reservations never exceed what is available; repeating does not duplicate | Atomic `UPDATE`, `CHECK` and idempotency key | `inventory.e2e-spec.ts` |
| Numbering without duplicates; an issued invoice is immutable | Per-series counter inside the transaction and a trigger | `billing.e2e-spec.ts` |
| Exact amounts | Arithmetic with `BigInt` and `Decimal`, never floats | `apps/api/src/billing/totals.spec.ts` |
| An SMTP failure is retried and the final error stays visible | Outbox with statuses and attempts | `apps/worker/src/email.test.ts` |
| Complete flow: customer → work order → quote → work → parts used → PDF invoice → email → payment | | `e2e/billing.spec.ts` |

## Try it

This starts everything (database, Redis, Mailpit, migrations and seed, API, worker and web) with fictional data:

```bash
docker compose -f infra/docker-compose.demo.yml up --build
```

The web app is at http://localhost:3000 and its emails at http://localhost:8025. If those ports are taken, change them with `DEMO_WEB_PORT` and `DEMO_MAIL_PORT`. The credentials in that file are only for the local demo. It opens in Spanish: choose English in the language picker of the sign-in page.

<details>
<summary><b>Demo accounts</b></summary>

After `pnpm db:seed`, all of them with the password in `SEED_PASSWORD` (`motorops-demo` by default). Fictional data.

| Email | Workshop | Role |
| --- | --- | --- |
| admin@norte.motorops.test | Taller Demo Norte | Administrator |
| recepcion@norte.motorops.test | Taller Demo Norte | Front desk |
| jefe@norte.motorops.test | Taller Demo Norte | Workshop manager |
| mecanico@norte.motorops.test | Taller Demo Norte | Mechanic |
| administracion@norte.motorops.test | Taller Demo Norte | Office |
| comercial@norte.motorops.test | Taller Demo Norte | Salesperson |
| admin@sur.motorops.test | Taller Demo Sur | Administrator |
| recepcion@sur.motorops.test | Taller Demo Sur | Front desk |
| gerente@motorops.test | Both | Administrator (Norte) and Administrator (Sur) |

</details>

<details>
<summary><b>Local development</b></summary>

Requirements: Node 24+, pnpm 10 and Docker Desktop.

```bash
cp .env.example .env
pnpm install
pnpm infra:up      # PostgreSQL (5433), Redis (6379), Mailpit (UI at http://localhost:8025)
pnpm db:migrate
pnpm db:seed       # fictional workshops "Taller Demo Norte" and "Taller Demo Sur" with appointments, work orders, shifts, low stock and quotes
pnpm dev           # web http://localhost:3000 · API http://localhost:3001/api/v1 · Swagger /api/docs
```

Checks: `pnpm build`, `pnpm lint`, `pnpm test`, `pnpm --filter api test:e2e` and `pnpm test:e2e` (Playwright, which starts the web app, the API and the worker if they are not running).

</details>

<details>
<summary><b>Keeping it always open on your PC</b></summary>

`pnpm dev` restarts every time the code changes. To use the application without interruptions there is a compiled version in containers, with the same database and the same `.env`:

```bash
pnpm app:up        # builds and starts (or updates) web, API and worker on ports 3000 and 3001; applies the migrations
pnpm app:down      # stops it, to use `pnpm dev` or the tests on those ports
```

It also makes one backup a day, verified by restoring it separately, in the folder chosen with `pnpm backup:folder` or by double-clicking `Elegir carpeta de copias.cmd` ("choose the backup folder"). Until one is chosen they go to `backups`, and the application says so. `pnpm backup:now` makes one on the spot and `pnpm backup:restore` recovers one into a new database ([ADR 0023](docs/en/adr/0023-copias-de-seguridad-comprobadas.md)).

It keeps running when you close the terminal and starts again with Docker Desktop. It does not show code changes until the next `pnpm app:up`, and it does not publish Swagger.

</details>

## Limits of the demo

- **Emails:** they go to Mailpit and never to real recipients. WhatsApp and Google Calendar are only offered if their keys are configured.
- **Languages:** the PDFs, the legal text of the signatures and the demo data are in Spanish.
- **Infrastructure:** Redis and Mailpit have no authentication and are only used inside the machine.
- **Tax:** the VeriFactu records and Facturae invoices are generated to show the format. They are neither signed nor sent.
