# MotorOps: what it is and how it is built

MotorOps is a multi-workshop ERP for garages: one user can work in several workshops with different roles, and every screen and endpoint is trimmed to the role (Administrator, Reception, Workshop manager, Mechanic, Administration, Sales).

![Home screen, with the month’s figures and the state of the open work orders](/wiki/dashboard.png)

## The modules

- **Calendar and planning.** Appointments, events and a view of who is working on what, by day and by week. See [Calendar and Google Calendar](./agenda).
- **Customers and vehicles.** A record for each customer with their vehicles and work order history; a vehicle can exist without a customer. See [Customers and vehicles](./clientes-y-vehiculos).
- **Work orders.** The heart of the workshop: diagnosis, customer approval, mechanics, parts and invoicing. See [Work orders](./ordenes-de-trabajo).
- **Time tracking.** Attendance (being at work) and work sessions (time booked to a work order), kept apart. See [Time tracking](./tiempos).
- **Inventory.** Parts with physical and reserved stock, and stock movements that cannot be changed. See [Inventory](./inventario).
- **Purchasing.** Suppliers and orders, from draft to receiving the goods. See [Purchasing](./compras).
- **Quotes and invoicing.** Versioned quotes, invoices numbered without gaps, the VeriFactu record and the customer’s signature on a tablet. See [Quotes and invoicing](./facturacion).
- **Communications.** Automatic notices to the customer (email and WhatsApp) with templates, rules and consent. See [Communications with the customer](./comunicaciones).
- **Courtesy cars.** The workshop’s own cars, lent while the customer’s is being repaired. See [Courtesy cars](./sustitucion).
- **Machinery fleet.** The workshop’s own machines (forklifts, pallet trucks…) on rental, sale, contract hire or leasing. See [Machinery fleet](./flota).
- **Machine catalogue.** The ones you can offer, with their dimensions and when to recommend each. See [Catalogue](./catalogo).
- **Analytics.** Charts for revenue, customers, vehicles, workshop, team and purchasing. See [Analytics](./analitica).
- **Employees.** Adding them, their hourly cost (visible only to those with permission) and their access to the application.
- **AI assistant.** Ask about your data or how to do something, and request charts. See [AI assistant](./asistente).
- **Settings and account.** The workshop’s tax details, rates and terms, and everyone’s own password. See [Settings and your account](./ajustes-y-cuenta).
- **Home and audit.** The workshop’s figures and a log of critical operations. See [Audit and security](./auditoria-seguridad).

## What today brings

The home screen starts with the day: **deliveries** promised for today or running late and vehicles ready to collect, **calls** to make with the phone number one tap away, **parts** that should arrive and **stalled jobs** with their reason. Each person sees only the lists that concern them. A call leaves the list when the customer replies, the appointment is confirmed or the vehicle is handed over. Below are the month’s figures, with a month picker.

## Searching and organising lists

A search box in the sidebar (also **Ctrl/⌘+K**) looks through work orders, customers, vehicles, invoices, parts, employees and suppliers at once, and only among what your role can see. In each list you can sort by clicking a column heading (a third click removes the sorting), and there are date and amount filters. More in [Searching, filtering and sorting](./buscar-y-filtrar).

## How it is built (in case you need to touch the code)

- **Monorepo** with pnpm workspaces: `apps/web` (Next.js), `apps/api` (NestJS), `apps/worker` (sends email), and `packages/shared`/`packages/db`, shared by the others.
- **A single PostgreSQL database** per deployment. The active workshop always comes from the user’s session, never from what the browser sends, so one workshop cannot see or touch another’s data.
- **History is not edited.** Stock movements, work order status changes and issued invoices are immutable; a correction is a new movement or document that offsets the old one, and it leaves its trace in the audit.
- **Money is never a `float`.** It travels as decimal text and is calculated with exact arithmetic.

More technical detail in `docs/en/arquitectura.md` and in the design decisions (`docs/en/adr/`), inside the repository.

## Deployment and backups

How the data is kept, what happens if the server goes down and how to recover it: see [Deployment, database and backups](./despliegue).

## Installing it and using it on a poor connection

On a phone, tablet or computer you can install it from the browser’s menu (**Install app** or **Add to home screen**), and it opens in its own window. The browser only offers this if the address starts with https or belongs to that same computer.

If you lose the connection while changing page, you will see a notice and the page will open by itself when it comes back. What you are typing in a form is not lost if sending fails: wait and save again.

## Notifications

The bell, next to the workshop’s name, tells you what has happened that concerns you: a customer answers their quote from the link, someone books online, a job is assigned to you, approved, gets its parts, is put on hold or is ready for delivery. Each notification leads to its work order (or to the calendar) and is marked as read when you open it. You are not notified of what you do yourself. They are kept for 60 days. In **Communications**, **To the team**, you can turn off the ones you do not want in your workshop.
