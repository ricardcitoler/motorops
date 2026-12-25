# MotorOps security audit — 24/12/2026

[Castellano](../auditoria-seguridad.md) · **English**

Commit reviewed: 96ad08e. It continues the one of 17/12/2026 (further down) and focuses on what was added afterwards: access and custom roles, passwords, files and signatures, AI assistant and MCP, broadcasts, WhatsApp, Google Calendar, purchasing, fleet, catalogue and courtesy cars. It was done by a single reviewer reading the code and attacking a local copy with its own database; there was no independent verification.

## Result

Six flaws reproduced and fixed, none of them critical. No code injection was found, nor any reading of another workshop's data by id, nor any way of getting around a permission.

| # | Severity | Flaw | Fix |
|---|---|---|---|
| 1 | Medium | The limit of 5 attempts per account did not count if the route was written `/auth/LOGIN` or `/auth/login/` (the limit of 30 per IP remained) | The limit is decided by the controller method |
| 2 | Medium | When an administrator set a new password, that person's MCP keys and recovery links stayed alive | `revokeCredentials` revokes sessions, keys and links |
| 3 | Low | From Access you could change your own password without typing the current one | 409: it is changed from "My account" |
| 4 | Low | Giving, changing or removing an access was not recorded in the audit log | `membership.create` and `membership.update` events, without the password |
| 5 | Medium | Only the signature's header was looked at: a broken image prevented that receipt's PDF from ever being generated, and one of 97 KB and 5000×5000 px blocked the API for about 0.6 s | PNG checked in full and with a maximum number of pixels |
| 6 | Medium | Whoever creates a person's account knows their password: if another workshop later added that email, they could get into it. It requires a malicious administrator and several real workshops | Access to a second workshop stays pending until the person confirms it from their email with a different password (`Membership.pending`). Accesses that already existed do not change |

Each one has its test in `apps/api/test/security.e2e-spec.ts`, which fails with the previous code.

## Open

- **WhatsApp number (to be validated).** The token belongs to the server and each workshop types its `phoneNumberId`, so one could enter another's. WhatsApp is not configured today.

## Dependencies and secrets

- `pnpm audit --prod`: two high ones, `effect` (GHSA-7589-6fvf-x4pw) and `mysql2` (GHSA-f763-mv98-7rv9). Both arrive only through the Prisma CLI; the application uses PostgreSQL and they are not considered reachable.
- 105 commits reviewed: no private keys or `.env`; the values that appear are the example ones.

## Recommended improvements (not vulnerabilities)

Done afterwards: the second factor and the notices (ADR 0024) and, on 25/12/2026, the CSP, the headers, the limit per account, the containers, encrypted mail and the expiry of the link (ADR 0080, which explains what is left as it is).

- Second factor for signing in, an email notice when the password changes and a login limit per account that does not depend on the IP.
- Full CSP and security headers in the API; Docker image without root or development dependencies; pin the Mailpit version; SMTP with TLS and credentials.
- Expiry for viewing the public quote, and storing only the hash of its link.
- On adding an email you can tell whether it already has an account ("Pending confirmation" appears), though no longer their name.
- Repeating a payment's key with another invoice of the same workshop should give an error and not repeat the previous answer.

## Limits

No second reviewer, no load tests or tests against external services. The schema and the migrations were only partly reviewed. It is neither a certification nor a legal review.

---

# MotorOps security audit — 17/12/2026

Commit reviewed: 60e0ef2 (includes that day's edit forms). Standard profile, full code review by 7 reviewers and real attacks against the local app with the seed.

## Summary

**There is no code injection.** I tried SQL (`' OR 1=1--`, `pg_sleep`), stored and reflected XSS (`<script>`, `<img onerror>`, `<svg onload>`), header injection in emails, extra fields in the body (`organizationId`, `id`), path traversal, and huge or malformed bodies. Everything is rejected or is stored and displayed escaped. Nor is there any crossing between workshops, CSRF or role escalation.

What I did find, by severity:

| # | Severity | Finding |
|---|---|---|
| 1 | Medium | An anonymous person can block signing in for every workshop (the login limit is counted by the IP of the Next proxy) |
| 2 | Medium | In development, the web app, the API and Swagger listen on the whole local network and accept the demo accounts with a public password |
| 3 | Low | Mechanics see in a product's history the work orders they are not assigned to |
| 4 | Low | Parts of a closed, cancelled or invoiced work order can be returned to the warehouse |
| 5 | Low | A completed work order can be cancelled and its invoice issued afterwards |
| 6 | Low | Ordinary invoices and quotes accept negative quantities (an F invoice with a negative total) |
| 7 | Low (a bug, not a security one) | Editing or deactivating a product changes its unit to "ud" and its minimum stock to 0 |
| 8 | Informational | A null byte, a huge work order number or gigantic amounts give a 500 error instead of a 400 |
| — | To be validated | Race on issuing an invoice while a line is being added |

Details and reproduction in FINDINGS-DETAIL.md; what is pending in NEEDS-VALIDATION.md.

## What was checked and held up

- **SQL injection:** there is only `$queryRaw` with tagged templates; searches are parameterized.
- **XSS:** React escapes everything; there is no `dangerouslySetInnerHTML`; redirects only go to fixed routes or UUIDs; `frame-ancestors 'none'`.
- **PDF and emails:** pdfkit only writes text; the email is validated with `z.email()` (CRLF, commas and names → 400) and the body is plain text.
- **Workshops:** Norte's admin against Sur's ids gets a 404 on reads, edits and cross references, and a 403 on switching to a workshop that is not theirs.
- **Roles:** all 80 routes have a policy. Mechanics do not see invoices, costs or other people's work orders (except finding 3). The front desk does not see costs and the office does not create customers.
- **Session and CSRF:** foreign or `null` Origin or `Sec-Fetch-Site: cross-site` → 403, also through the web app. The cookie is `__Host-`, HttpOnly and Lax, and rotates on signing in and on switching workshop. Login errors are generic and do not reveal whether an account exists.
- **Login limit:** variants with upper case and spaces count as the same account, and `X-Forwarded-For` does not avoid it.
- **Dependencies:** `pnpm audit --prod` gives one high, `effect` (ReDoS), inside the Prisma CLI and not reachable from the server. The lockfile has integrity hashes, `.dockerignore` excludes `.env`, and there are no secrets in git.

## Recommended improvements (not vulnerabilities)

- A full CSP in the web app; helmet-style headers in the API; remove `X-Powered-By`.
- Swagger only outside production. The Docker image runs as root (`USER node`). Pin the base images by digest.
- Escape `%` and `_` in searches (today `q=%` lists everything, though only from the workshop itself).
- The idempotency key of payments and stock, reused with another invoice or product, should give a 422 and not a silent no-op.
- The workshop manager can correct their own attendance (it is audited). Changing the estimated minutes of an approved task does not invalidate the approval.
- `StockMovement.referenceId` and `DocumentLine.taskId/productId` without a composite FK; some `update`s by `id` after a read with the workshop.

## Scope and limits

- The tests were done locally (web :3000, API :3001, development database). The test data was deleted afterwards.
- I did not test from another device on the network (finding 2) or the concurrent race.
- This is the first pass and there are no earlier runs to compare with, so it does not guarantee that nothing is left.

# Confirmed findings — details

Each one was reproduced against the local app; the output is in agents/parent-dynamic/artifacts/.

## 1. An anonymous person can block signing in for every workshop (login limit counted by the IP of the Next proxy)

**Severity:** Medium (likelihood: no authentication, a few requests, repeatable. Impact: nobody can sign in for 15 minutes in any workshop; it exposes no data and open sessions carry on.)

All browser traffic reaches the API through the Next rewrite, so the API sees the same IP (the web server's) for every client. The login limit (30 attempts/15 min per route and 5 per account) is calculated with that IP: 30 failed attempts by anyone block login for all users of all workshops for 15 minutes, and 5 attempts with a victim's email leave them unable to get in, from anywhere. It can be repeated endlessly. Sessions already open keep working.

**Cause:** app.module.ts uses req.ip as the throttler's key without trust proxy or the client's real IP; behind the Next rewrite req.ip is always the web server's.

**How to reproduce it** (Anyone without an account who can open the web app.):

1. With pnpm dev and the seed, send 5 logins with a wrong password for recepcion@sur.motorops.test to http://localhost:3000/api/v1/auth/login.
2. From another client (another X-Forwarded-For), sign in with that account's correct password: 429.
3. Send 30 failed logins with non-existent emails; then admin@sur.motorops.test with its correct password: 429.

Requests: `POST /api/v1/auth/login {"email":"nadie0-e2e@example.test","password":"x"} ×30 (different emails, different X-Forwarded-For)`; `POST /api/v1/auth/login {"email":"recepcion@sur.motorops.test","password":"wrong"} ×5`

**Observed result:** Victim with the correct password → 429. After 24 failures with made-up emails, the login of another workshop's admin → 429 (agents/parent-dynamic/artifacts/p10-throttle.out).

**Proposed fix:** Count by the client's real IP: Next forwards X-Forwarded-For and the API trusts only the proxy (app.set("trust proxy", "loopback") in dev; the IP/network of the web container in the demo). Limit the "account" throttler to the login route and add a higher per-email counter to slow down spreading across IPs.

**Code:** `apps/web/next.config.ts:6`, `apps/api/src/app.module.ts:36`, `apps/api/src/auth/auth.controller.ts:22`

## 2. In development the web app, the API and Swagger listen on the whole local network and accept the demo accounts with a public password

**Severity:** Medium (likelihood: requires being on the same network while pnpm dev is running; the firewall allows it. Impact: ADMIN of both workshops over development data (fictional or test).)

pnpm dev (and Playwright) start the API (app.listen without a host) and next dev without -H, so they listen on 0.0.0.0. The Windows firewall has an inbound rule "Node.js JavaScript Runtime" that allows node.exe on the Public profile, and the PC's Ethernet interface is on the Public profile. Anyone on the same network can sign in with gerente@motorops.test / motorops-demo, which is ADMIN of both workshops and is published in the README, and see Swagger at :3001/api/docs. Postgres, Redis and Mailpit are limited to 127.0.0.1.

**Cause:** The development servers do not set the listening host to 127.0.0.1 and the seed accounts have a known password.

**How to reproduce it** (Another device on the same local network as the development PC.):

1. With pnpm dev up: netstat -ano | findstr LISTENING shows 0.0.0.0:3000 and 0.0.0.0:3001.
2. Get-NetConnectionProfile and the firewall rule of node.exe: Public profile and Allow on Public.
3. Open http://<PC-network-IP>:3000/login and http://<PC-network-IP>:3001/api/docs using the PC's network IP.

Requests: `POST http://<LAN-IP>:3001/api/v1/auth/login {"email":"gerente@motorops.test","password":"motorops-demo"}`; `GET http://<LAN-IP>:3001/api/docs`

**Observed result:** Listening on 0.0.0.0/[::]; the network IP <PC-network-IP> serves /login (200) and /api/docs (200); inbound Allow rule for node.exe on the Public profile. It was not tested from another device.

**Proposed fix:** app.listen(port, process.env.API_HOST ?? "127.0.0.1") and "next dev --port 3000 -H 127.0.0.1"; Swagger only outside production. Optional: remove the firewall rule of node.exe on the Public profile.

**Code:** `apps/api/src/main.ts:20`, `apps/web/package.json:6`, `apps/api/src/main.ts:18`, `apps/api/scripts/seed.ts:7`

## 3. Mechanics see in a product's history the work orders they are not assigned to

**Severity:** Low (likelihood: any mechanic, one request. Impact: only work order codes, quantities and names of colleagues in the same workshop.)

GET /products/:id/movements only filters by workshop and product. A mechanic, who should only see their own work orders, gets the code, the id, the quantities and the name of whoever made each movement of any work order in the workshop. No amounts or customer data.

**Cause:** InventoryService.movements() does not apply workOrderScope to movements linked to work orders.

**How to reproduce it** (A mechanic of the workshop.):

1. As jefe@norte, reserve a part on work order OT-00001 (not assigned to the mechanic).
2. As mecanico@norte: GET /work-orders/<OT-00001> → 404.
3. As mecanico@norte: GET /products/<product>/movements.

Requests: `GET /api/v1/products/<product>/movements`

**Observed result:** The response includes {"type":"RESERVE","workOrderCode":"OT-00001","actorName":"Julia Jefa de taller"} (p8-movements.out).

**Proposed fix:** In movements(), if the user lacks workOrders.viewAll, add to the where OR [{ workOrderId: null }, { workOrder: workOrderScope(user) }].

**Code:** `apps/api/src/inventory/inventory.controller.ts:40`, `apps/api/src/inventory/inventory.service.ts:103`, `apps/api/src/inventory/inventory.service.ts:112`

## 4. Parts of a closed, cancelled or already invoiced work order can be returned to the warehouse

**Severity:** Low (likelihood: legitimate role, one click. Impact: mismatch between warehouse and invoice inside the workshop.)

returnPart does not check the status of the work order. An assigned mechanic or a manager can return to stock parts fitted on a finished work order with an issued invoice: the stock goes up and the invoice still charges for the part.

**Cause:** reserve() and consume() check the status of the work order; returnPart() only checks the scope.

**How to reproduce it** (A user with parts permission.):

1. Take a test work order to COMPLETED with a fitted part, issue its invoice and cancel it.
2. Return the consumed part.

Requests: `POST /api/v1/stock-movements/<consumption>/returns {"quantity":"1","idempotencyKey":"..."}`

**Observed result:** 201; oil stock 54.5 → 55.5 on a cancelled work order with an issued invoice (p9-logic.out).

**Proposed fix:** In returnPart, reject with a 409 if the work order is not APPROVED, IN_PROGRESS or ON_HOLD.

**Code:** `apps/api/src/inventory/inventory.controller.ts:111`, `apps/api/src/inventory/inventory.service.ts:270`, `apps/api/src/inventory/inventory.service.ts:271`

## 5. A completed work order can be cancelled, and a cancelled work order invoiced afterwards

**Severity:** Low (likelihood: legitimate roles, no tricks. Impact: internal accounting inconsistency.)

The transition to CANCELLED is allowed from COMPLETED and does not look at whether there are invoices; issue() does not check the status of the work order either. An invoice is left issued on a cancelled work order.

**Cause:** WORK_ORDER_TRANSITIONS allows COMPLETED → CANCELLED unconditionally and issue() does not revalidate the work order.

**How to reproduce it** (Internal users with those roles.):

1. A completed work order with a draft invoice.
2. Cancel it.
3. Issue the invoice.

Requests: `POST /work-orders/<wo>/transitions {"to":"CANCELLED","reason":"..."}`; `POST /invoices/<id>/issue {}`

**Observed result:** Both 201; F2026 invoice ISSUED on a CANCELLED work order (p9-logic.out).

**Proposed fix:** Block CANCELLED if an invoice exists (draft or issued) and require a COMPLETED or DELIVERED work order in issue().

**Code:** `apps/api/src/work-orders/work-orders.controller.ts:51`, `packages/shared/src/index.ts:384`, `apps/api/src/billing/billing.service.ts:314`

## 6. Ordinary invoices and quotes accept negative quantities (an F invoice with a negative total)

**Severity:** Low (likelihood: legitimate role. Impact: inconsistent tax documents inside the workshop.)

The line schema accepts negative quantities on any document. An invoice of the ordinary series was issued with a total of -€166.38, that is, a credit without a corrective invoice or a reason. The front desk can also put negative lines on quotes.

**Cause:** A single signed createLineSchema for invoices, corrective invoices and quotes.

**How to reproduce it** (Internal user.):

1. Draft F invoice.
2. Add the negative line and issue.

Requests: `POST /invoices/<id>/lines {"kind":"OTHER","description":"abono","quantity":"-3","unitPrice":"50"}`

**Observed result:** F2026 invoice issued with a total of -166.38; negative line on a quote → 201 (p9-logic.out, p11-robust.out).

**Proposed fix:** quantity > 0 except on corrective invoices; on corrective ones only negative and without exceeding the original total.

**Code:** `apps/api/src/billing/billing.controller.ts:118`, `packages/shared/src/index.ts:889`, `apps/api/src/billing/billing.service.ts:552`

## 7. Editing a product ("Deactivate" included) changes its unit to "ud" and its minimum stock to 0

**Severity:** Low (likelihood: happens in normal use. Impact: silent corruption of inventory data; it is not a security flaw.)

updateProductSchema inherits the default values of the creation schema. Any PATCH that does not send unit or minStock overwrites them. An oil in litres with a minimum of 5 is left in "ud" and without a low stock warning on being deactivated or having another field edited.

**Cause:** createProductSchema.partial() keeps the .default() of unit and minStock in Zod 4.

**How to reproduce it** (Normal use of the web app.):

1. Create a product with unit "l", minStock 5.
2. PATCH {active:false}.
3. GET the product.

Requests: `PATCH /api/v1/products/<id> {"active":false}`

**Observed result:** unit "ud", minStock "0" (p9-logic.out).

**Proposed fix:** Define the edit schema without .default() (or remove the defaults from the creation schema and apply them in the service) and a partial PATCH test.

**Code:** `apps/web/src/app/(app)/inventario/[id]/page.tsx:107`, `packages/shared/src/index.ts:699`, `apps/api/src/inventory/inventory.service.ts:137`

## 8. Some odd inputs return a 500 error instead of a 400

**Severity:** Informational (likelihood: trivial. Impact: only a generic 500 response.)

A null byte in the search (q=%00), a huge work order number (q=99999999999) or gigantic line amounts produce a 500. It leaks no information (generic message) and does not affect others, but it clutters the logs.

**Cause:** Values that Postgres rejects (NUL, Int32, DECIMAL(12,2)) are not bounded earlier in the schemas.

**How to reproduce it** (Authenticated user.):

1. Send each request.

Requests: `GET /work-orders?q=99999999999`; `GET /customers?q=%00`; `quantity 999999999 × unitPrice 99999999`

**Observed result:** 500 with a generic message (p11-robust.out).

**Proposed fix:** Reject \u0000 in the search schema, bound the work order number to Int32 and the line amount to the maximum of DECIMAL(12,2).

**Code:** `apps/api/src/work-orders/work-orders.service.ts:61`, `apps/api/src/customers/customers.service.ts:26`, `packages/shared/src/index.ts:841`

# To be validated

## Race on issuing an invoice while a line is being added

issue() reads the lines before opening the transaction; a line added at the same time could end up on the issued invoice without being in its total or its PDF.

**Supposed cause:** Reading the lines and calculating the totals outside the transaction, without locking the invoice.

**What is missing:** It requires simultaneous requests with timing; it was not run.

**How to validate it:** Launch issue and addLine in parallel 20 times on a draft and compare the stored total with the sum of the lines.

It is an integrity problem between users of the same role (office), not one of privileges.

---

## Status after the fixes (17/12/2026)

The eight findings and the race on issuing are fixed, each with its test (API e2e 71/71, Playwright 14/14):

1. Login: the web app sets `X-Forwarded-For` with the socket's IP (`apps/web/server.mjs`) and the API trusts only local proxies; the "per account" limit applies only to login. Verified: rotating `X-Forwarded-For` no longer gets around the limit (401×5, 429).
2. The web app and the API listen on 127.0.0.1 (the network IP does not answer) and Swagger is not mounted in production. No changes to the firewall.
3. Product movements with the mechanic's work order scope.
4. Returns rejected (409) with the work order in quality check, closed or cancelled; the button is hidden.
5. A work order with an issued, uncorrected invoice is not cancelled; an ordinary invoice is not issued for a work order that is not completed or delivered.
6. Positive quantities on ordinary invoices and quotes; negative ones only on corrective invoices (422).
7. The product schema no longer has default values that editing would put back.
8. Null byte → 400, huge work order number → no results, line amount above 10⁹ → 400.
9. Issuing: it locks the invoice (`FOR UPDATE`) and checks that the lines have not changed.

Pending then and done on 25/12/2026 (ADR 0080): full CSP, security headers in the API, Docker image without root, a global counter per email in addition to the email+IP one.
