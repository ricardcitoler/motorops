# Auditoría de seguridad de MotorOps — 24/12/2026

**Castellano** · [English](en/auditoria-seguridad.md)

Commit revisado: 96ad08e. Continúa la del 17/12/2026 (más abajo) y se centra en lo añadido después: accesos y roles propios, contraseñas, archivos y firmas, asistente de IA y MCP, comunicados, WhatsApp, Google Calendar, compras, flota, catálogo y vehículos de sustitución. La hizo un solo revisor leyendo el código y atacando una copia local con su propia base de datos; no hubo verificación independiente.

## Resultado

Seis fallos reproducidos y corregidos, ninguno crítico. No se encontró inyección de código, ni lectura de datos de otro taller por id, ni forma de saltarse un permiso.

| # | Gravedad | Fallo | Corrección |
|---|---|---|---|
| 1 | Media | El límite de 5 intentos por cuenta no contaba si la ruta se escribía `/auth/LOGIN` o `/auth/login/` (quedaba el de 30 por IP) | El límite se decide por el método del controlador |
| 2 | Media | Al poner un administrador una contraseña nueva, seguían vivas las claves MCP y los enlaces de recuperación de esa persona | `revokeCredentials` anula sesiones, claves y enlaces |
| 3 | Baja | Desde Accesos se podía cambiar la contraseña propia sin escribir la actual | 409: se cambia desde «Mi cuenta» |
| 4 | Baja | Dar, cambiar o quitar un acceso no quedaba en Auditoría | Eventos `membership.create` y `membership.update`, sin la contraseña |
| 5 | Media | Solo se miraba la cabecera de la firma: una imagen rota impedía generar para siempre el PDF de ese resguardo, y una de 97 KB y 5000×5000 px bloqueaba la API unos 0,6 s | PNG comprobado entero y con un máximo de píxeles |
| 6 | Media | Quien crea la cuenta de una persona conoce su contraseña: si otro taller añadía después ese email, podía entrar en él. Exige un administrador malintencionado y varios talleres reales | El acceso a un segundo taller queda pendiente hasta que la persona lo confirma desde su correo con una contraseña distinta (`Membership.pending`). Los accesos que ya existían no cambian |

Cada uno tiene su prueba en `apps/api/test/security.e2e-spec.ts`, que falla con el código anterior.

## Abierto

- **Número de WhatsApp (por validar).** El token es del servidor y cada taller escribe su `phoneNumberId`, así que uno podría poner el de otro. WhatsApp no está configurado hoy.

## Dependencias y secretos

- `pnpm audit --prod`: dos altas, `effect` (GHSA-7589-6fvf-x4pw) y `mysql2` (GHSA-f763-mv98-7rv9). Las dos llegan solo por la CLI de Prisma; la aplicación usa PostgreSQL y no se consideran alcanzables.
- 105 commits revisados: sin claves privadas ni `.env`; los valores que aparecen son los de ejemplo.

## Mejoras recomendadas (no son vulnerabilidades)

Hechas después: el segundo factor y los avisos (ADR 0024) y, el 25/12/2026, la CSP, las cabeceras, el límite por cuenta, los contenedores, el correo cifrado y la caducidad del enlace (ADR 0080, que explica lo que se deja como está).

- Segundo factor de acceso, aviso por email al cambiar la contraseña y un límite de login por cuenta que no dependa de la IP.
- CSP completa y cabeceras de seguridad en la API; imagen Docker sin root ni dependencias de desarrollo; fijar la versión de Mailpit; SMTP con TLS y credenciales.
- Caducidad para ver el presupuesto público y guardar solo la huella de su enlace.
- Al añadir un email se sabe si ya tiene cuenta (sale «Pendiente de confirmar»), aunque ya no su nombre.
- Repetir la clave de un cobro con otra factura del mismo taller debería dar error y no repetir la respuesta anterior.

## Límites

Sin segundo revisor, sin pruebas de carga ni contra servicios externos. El esquema y las migraciones se revisaron solo en parte. No es una certificación ni una revisión legal.

---

# Auditoría de seguridad de MotorOps — 17/12/2026

Commit revisado: 60e0ef2 (incluye los formularios de edición de hoy). Perfil estándar, revisión completa del código por 7 revisores y ataques reales contra la app en local con el seed.

## Resumen

**No hay inyección de código.** Probé SQL (`' OR 1=1--`, `pg_sleep`), XSS guardado y reflejado (`<script>`, `<img onerror>`, `<svg onload>`), inyección de cabeceras en emails, campos extra en el cuerpo (`organizationId`, `id`), recorrido de rutas y cuerpos enormes o malformados. Todo se rechaza o se guarda y se muestra escapado. Tampoco hay cruce entre talleres, CSRF ni escalada de rol.

Lo que sí encontré, por gravedad:

| # | Gravedad | Hallazgo |
|---|---|---|
| 1 | Media | Un anónimo puede bloquear el inicio de sesión de todos los talleres (el límite de login se cuenta por la IP del proxy de Next) |
| 2 | Media | En desarrollo, la web, la API y Swagger escuchan en toda la red local y aceptan las cuentas demo con contraseña pública |
| 3 | Baja | El mecánico ve en el historial de un producto las OT que no tiene asignadas |
| 4 | Baja | Se pueden devolver al almacén recambios de una OT cerrada, anulada o facturada |
| 5 | Baja | Se puede anular una OT completada y emitir después su factura |
| 6 | Baja | Facturas normales y presupuestos aceptan cantidades negativas (factura F con total negativo) |
| 7 | Baja (fallo, no de seguridad) | Editar o dar de baja un producto cambia su unidad a "ud" y su stock mínimo a 0 |
| 8 | Informativa | Byte nulo, número de OT enorme o importes gigantes dan error 500 en vez de 400 |
| — | Por validar | Carrera al emitir una factura mientras se añade una línea |

Detalle y reproducción en FINDINGS-DETAIL.md; lo pendiente en NEEDS-VALIDATION.md.

## Lo que se comprobó y aguantó

- **Inyección SQL:** solo hay `$queryRaw` con plantillas etiquetadas; las búsquedas van parametrizadas.
- **XSS:** React escapa todo; no hay `dangerouslySetInnerHTML`; las redirecciones solo van a rutas fijas o UUID; `frame-ancestors 'none'`.
- **PDF y emails:** pdfkit solo escribe texto; el email se valida con `z.email()` (CRLF, comas y nombres → 400) y el cuerpo es texto plano.
- **Talleres:** el admin de Norte contra ids de Sur recibe 404 en lecturas, ediciones y referencias cruzadas, y 403 al cambiar a un taller ajeno.
- **Roles:** las 80 rutas tienen política. El mecánico no ve facturas, costes ni OT ajenas (salvo el hallazgo 3). Recepción no ve costes y administración no crea clientes.
- **Sesión y CSRF:** Origin ajeno, `null` o `Sec-Fetch-Site: cross-site` → 403, también a través de la web. La cookie es `__Host-`, HttpOnly y Lax, y rota al entrar y al cambiar de taller. Los errores de login son genéricos y no permiten saber si una cuenta existe.
- **Límite de login:** las variantes de mayúsculas y espacios cuentan como la misma cuenta, y `X-Forwarded-For` no lo evita.
- **Dependencias:** `pnpm audit --prod` da una alta, `effect` (ReDoS), dentro de la CLI de Prisma y no alcanzable desde el servidor. El lockfile tiene hashes de integridad, `.dockerignore` excluye `.env`, y no hay secretos en git.

## Mejoras recomendadas (no son vulnerabilidades)

- Una CSP completa en la web; cabeceras tipo helmet en la API; quitar `X-Powered-By`.
- Swagger solo fuera de producción. La imagen Docker corre como root (`USER node`). Fijar las imágenes base por digest.
- Escapar `%` y `_` en las búsquedas (hoy `q=%` lista todo, aunque solo del propio taller).
- La clave de idempotencia de cobros y de stock, reutilizada con otra factura o producto, debería dar 422 y no un no-op silencioso.
- El jefe de taller puede corregir sus propios fichajes (queda auditado). Cambiar los minutos estimados de una tarea aprobada no invalida la aprobación.
- `StockMovement.referenceId` y `DocumentLine.taskId/productId` sin FK compuesta; algunos `update` por `id` después de una lectura con taller.

## Alcance y límites

- Las pruebas se hicieron en local (web :3000, API :3001, base de desarrollo). Los datos de prueba se borraron después.
- No probé desde otro dispositivo de la red (hallazgo 2) ni la carrera concurrente.
- Este es el primer pase y no hay ejecuciones previas con las que comparar, así que no garantiza que no quede nada.
# Hallazgos confirmados — detalle

Cada uno se reprodujo contra la app local; la salida está en agents/parent-dynamic/artifacts/.

## 1. Un anónimo puede bloquear el inicio de sesión de todos los talleres (límite de login contado por la IP del proxy de Next)

**Gravedad:** Media (probabilidad: Sin autenticación, unas pocas peticiones, repetible. Impacto: Nadie puede iniciar sesión durante 15 minutos en ningún taller; no expone datos y las sesiones abiertas siguen.)

Todo el tráfico del navegador llega a la API a través del rewrite de Next, así que la API ve la misma IP (la del servidor web) para todos los clientes. El límite de login (30 intentos/15 min por ruta y 5 por cuenta) se calcula con esa IP: 30 intentos fallidos de cualquiera bloquean el login de todos los usuarios de todos los talleres durante 15 minutos, y 5 intentos con el email de una víctima la dejan sin poder entrar, desde cualquier sitio. Se puede repetir sin fin. Las sesiones ya abiertas siguen funcionando.

**Causa:** app.module.ts usa req.ip como clave del throttler sin trust proxy ni IP real del cliente; detrás del rewrite de Next req.ip es siempre la del servidor web.

**Cómo reproducirlo** (Cualquier persona sin cuenta que pueda abrir la web.):

1. Con pnpm dev y el seed, enviar 5 logins con contraseña incorrecta para recepcion@sur.motorops.test a http://localhost:3000/api/v1/auth/login.
2. Desde otro cliente (otra X-Forwarded-For), iniciar sesión con la contraseña correcta de esa cuenta: 429.
3. Enviar 30 logins fallidos con emails inexistentes; después admin@sur.motorops.test con su contraseña correcta: 429.

Peticiones: `POST /api/v1/auth/login {"email":"nadie0-e2e@example.test","password":"x"} ×30 (emails distintos, X-Forwarded-For distintos)`; `POST /api/v1/auth/login {"email":"recepcion@sur.motorops.test","password":"wrong"} ×5`

**Resultado observado:** Víctima con contraseña correcta → 429. Tras 24 fallos con emails inventados, el login del admin de otro taller → 429 (agents/parent-dynamic/artifacts/p10-throttle.out).

**Arreglo propuesto:** Contar por la IP real del cliente: Next reenvía X-Forwarded-For y la API confía solo en el proxy (app.set("trust proxy", "loopback") en dev; la IP/red del contenedor web en la demo). Limitar el throttler "account" a la ruta de login y añadir un contador por email más alto para frenar el reparto entre IPs.

**Código:** `apps/web/next.config.ts:6`, `apps/api/src/app.module.ts:36`, `apps/api/src/auth/auth.controller.ts:22`

## 2. En desarrollo la web, la API y Swagger escuchan en toda la red local y aceptan las cuentas demo con contraseña pública

**Gravedad:** Media (probabilidad: Requiere estar en la misma red mientras corre pnpm dev; el firewall lo permite. Impacto: ADMIN de ambos talleres sobre datos de desarrollo (ficticios o de prueba).)

pnpm dev (y Playwright) arrancan la API (app.listen sin host) y next dev sin -H, así que escuchan en 0.0.0.0. El firewall de Windows tiene una regla de entrada "Node.js JavaScript Runtime" que permite node.exe en el perfil Público, y la interfaz Ethernet del PC está en perfil Público. Cualquiera en la misma red puede entrar con gerente@motorops.test / motorops-demo, que es ADMIN de los dos talleres y está publicada en el README, y ver Swagger en :3001/api/docs. Postgres, Redis y Mailpit sí están limitados a 127.0.0.1.

**Causa:** Los servidores de desarrollo no fijan el host de escucha a 127.0.0.1 y las cuentas seed tienen una contraseña conocida.

**Cómo reproducirlo** (Otro dispositivo en la misma red local que el PC de desarrollo.):

1. Con pnpm dev levantado: netstat -ano | findstr LISTENING muestra 0.0.0.0:3000 y 0.0.0.0:3001.
2. Get-NetConnectionProfile y la regla de firewall de node.exe: perfil Public y Allow en Public.
3. Abrir http://<IP-de-red-del-PC>:3000/login y http://<IP-de-red-del-PC>:3001/api/docs usando la IP de red del PC.

Peticiones: `POST http://<IP-LAN>:3001/api/v1/auth/login {"email":"gerente@motorops.test","password":"motorops-demo"}`; `GET http://<IP-LAN>:3001/api/docs`

**Resultado observado:** Escucha en 0.0.0.0/[::]; la IP de red <IP-de-red-del-PC> sirve /login (200) y /api/docs (200); regla de entrada Allow para node.exe en el perfil Public. No se probó desde otro dispositivo.

**Arreglo propuesto:** app.listen(port, process.env.API_HOST ?? "127.0.0.1") y "next dev --port 3000 -H 127.0.0.1"; Swagger solo fuera de producción. Opcional: quitar la regla de firewall de node.exe en perfil Público.

**Código:** `apps/api/src/main.ts:20`, `apps/web/package.json:6`, `apps/api/src/main.ts:18`, `apps/api/scripts/seed.ts:7`

## 3. El mecánico ve en el historial de un producto las OT que no tiene asignadas

**Gravedad:** Baja (probabilidad: Cualquier mecánico, una petición. Impacto: Solo códigos de OT, cantidades y nombres de compañeros del mismo taller.)

GET /products/:id/movements filtra solo por taller y producto. Un mecánico, que solo debería ver sus OT, obtiene el código, el id, las cantidades y el nombre de quien hizo cada movimiento de cualquier OT del taller. Sin importes ni datos de cliente.

**Causa:** InventoryService.movements() no aplica workOrderScope a los movimientos ligados a OT.

**Cómo reproducirlo** (Mecánico del taller.):

1. Como jefe@norte, reservar un recambio en la OT-00001 (no asignada al mecánico).
2. Como mecanico@norte: GET /work-orders/<OT-00001> → 404.
3. Como mecanico@norte: GET /products/<producto>/movements.

Peticiones: `GET /api/v1/products/<producto>/movements`

**Resultado observado:** La respuesta incluye {"type":"RESERVE","workOrderCode":"OT-00001","actorName":"Julia Jefa de taller"} (p8-movements.out).

**Arreglo propuesto:** En movements(), si el usuario no tiene workOrders.viewAll, añadir al where OR [{ workOrderId: null }, { workOrder: workOrderScope(user) }].

**Código:** `apps/api/src/inventory/inventory.controller.ts:40`, `apps/api/src/inventory/inventory.service.ts:103`, `apps/api/src/inventory/inventory.service.ts:112`

## 4. Se pueden devolver al almacén recambios de una OT cerrada, anulada o ya facturada

**Gravedad:** Baja (probabilidad: Rol legítimo, un clic. Impacto: Descuadre entre almacén y factura dentro del taller.)

returnPart no comprueba el estado de la OT. Un mecánico asignado o un jefe puede devolver al stock piezas montadas en una OT terminada con factura emitida: el stock sube y la factura sigue cobrando la pieza.

**Causa:** reserve() y consume() comprueban el estado de la OT; returnPart() solo comprueba el scope.

**Cómo reproducirlo** (Usuario con permiso de recambios.):

1. Llevar una OT de prueba a COMPLETED con un recambio montado, emitir su factura y anularla.
2. Devolver el recambio consumido.

Peticiones: `POST /api/v1/stock-movements/<consumo>/returns {"quantity":"1","idempotencyKey":"..."}`

**Resultado observado:** 201; stock del aceite 54.5 → 55.5 en una OT anulada con factura emitida (p9-logic.out).

**Arreglo propuesto:** En returnPart, rechazar con 409 si la OT no está en APPROVED, IN_PROGRESS u ON_HOLD.

**Código:** `apps/api/src/inventory/inventory.controller.ts:111`, `apps/api/src/inventory/inventory.service.ts:270`, `apps/api/src/inventory/inventory.service.ts:271`

## 5. Se puede anular una OT completada y facturar después una OT anulada

**Gravedad:** Baja (probabilidad: Roles legítimos, sin trucos. Impacto: Incoherencia contable interna.)

La transición a CANCELLED se permite desde COMPLETED y no mira si hay facturas; issue() tampoco revisa el estado de la OT. Queda una factura emitida sobre una OT anulada.

**Causa:** WORK_ORDER_TRANSITIONS permite COMPLETED → CANCELLED sin condición e issue() no revalida la OT.

**Cómo reproducirlo** (Usuarios internos con esos roles.):

1. OT completada con borrador de factura.
2. Anularla.
3. Emitir la factura.

Peticiones: `POST /work-orders/<ot>/transitions {"to":"CANCELLED","reason":"..."}`; `POST /invoices/<id>/issue {}`

**Resultado observado:** Ambas 201; factura ISSUED F2026 sobre OT CANCELLED (p9-logic.out).

**Arreglo propuesto:** Bloquear CANCELLED si existe factura (borrador o emitida) y en issue() exigir OT COMPLETED o DELIVERED.

**Código:** `apps/api/src/work-orders/work-orders.controller.ts:51`, `packages/shared/src/index.ts:384`, `apps/api/src/billing/billing.service.ts:314`

## 6. Facturas normales y presupuestos aceptan cantidades negativas (factura F con total negativo)

**Gravedad:** Baja (probabilidad: Rol legítimo. Impacto: Documentos fiscales incoherentes dentro del taller.)

El esquema de línea admite cantidades negativas en cualquier documento. Se emitió una factura de la serie ordinaria con total -166,38 €, es decir, un abono sin rectificativa ni motivo. Recepción también puede meter líneas negativas en presupuestos.

**Causa:** Un único createLineSchema con signo para facturas, rectificativas y presupuestos.

**Cómo reproducirlo** (Usuario interno.):

1. Borrador de factura F.
2. Añadir la línea negativa y emitir.

Peticiones: `POST /invoices/<id>/lines {"kind":"OTHER","description":"abono","quantity":"-3","unitPrice":"50"}`

**Resultado observado:** Factura F2026 emitida con total -166.38; línea negativa en presupuesto → 201 (p9-logic.out, p11-robust.out).

**Arreglo propuesto:** quantity > 0 salvo en rectificativas; en rectificativas solo negativas y sin superar el total original.

**Código:** `apps/api/src/billing/billing.controller.ts:118`, `packages/shared/src/index.ts:889`, `apps/api/src/billing/billing.service.ts:552`

## 7. Editar un producto (incluido "Dar de baja") cambia su unidad a "ud" y su stock mínimo a 0

**Gravedad:** Baja (probabilidad: Ocurre en el uso normal. Impacto: Corrupción silenciosa de datos de inventario; no es un fallo de seguridad.)

updateProductSchema hereda los valores por defecto del alta. Cualquier PATCH que no envíe unit o minStock los sobrescribe. Un aceite en litros con mínimo 5 queda en "ud" y sin alerta de stock bajo al darlo de baja o editar otro campo.

**Causa:** createProductSchema.partial() conserva los .default() de unit y minStock en Zod 4.

**Cómo reproducirlo** (Uso normal de la web.):

1. Crear producto unit "l", minStock 5.
2. PATCH {active:false}.
3. GET del producto.

Peticiones: `PATCH /api/v1/products/<id> {"active":false}`

**Resultado observado:** unit "ud", minStock "0" (p9-logic.out).

**Arreglo propuesto:** Definir el esquema de edición sin .default() (o quitar los defaults del alta y aplicarlos en el servicio) y un test de PATCH parcial.

**Código:** `apps/web/src/app/(app)/inventario/[id]/page.tsx:107`, `packages/shared/src/index.ts:699`, `apps/api/src/inventory/inventory.service.ts:137`

## 8. Algunas entradas raras devuelven error 500 en vez de 400

**Gravedad:** Informativa (probabilidad: Trivial. Impacto: Solo una respuesta 500 genérica.)

Un byte nulo en la búsqueda (q=%00), un número de OT enorme (q=99999999999) o importes de línea gigantes producen 500. No filtra información (mensaje genérico) ni afecta a otros, pero ensucia los logs.

**Causa:** Valores que Postgres rechaza (NUL, Int32, DECIMAL(12,2)) no se acotan antes en los esquemas.

**Cómo reproducirlo** (Usuario autenticado.):

1. Enviar cada petición.

Peticiones: `GET /work-orders?q=99999999999`; `GET /customers?q=%00`; `quantity 999999999 × unitPrice 99999999`

**Resultado observado:** 500 con mensaje genérico (p11-robust.out).

**Arreglo propuesto:** Rechazar \u0000 en el esquema de búsqueda, acotar el número de OT a Int32 y el importe de línea al máximo de DECIMAL(12,2).

**Código:** `apps/api/src/work-orders/work-orders.service.ts:61`, `apps/api/src/customers/customers.service.ts:26`, `packages/shared/src/index.ts:841`
# Por validar

## Carrera al emitir una factura mientras se añade una línea

issue() lee las líneas antes de abrir la transacción; una línea añadida a la vez podría quedar en la factura emitida sin estar en su total ni en su PDF.

**Causa supuesta:** Lectura de líneas y cálculo de totales fuera de la transacción, sin bloquear la factura.

**Qué falta:** Requiere peticiones simultáneas con temporización; no se ejecutó.

**Cómo validarlo:** Lanzar en paralelo 20 veces issue y addLine sobre un borrador y comparar el total guardado con la suma de líneas.

Es un problema de integridad entre usuarios del mismo rol (administración), no de privilegios.

---

## Estado tras las correcciones (17/12/2026)

Los ocho hallazgos y la carrera al emitir están corregidos, cada uno con su test (API e2e 71/71, Playwright 14/14):

1. Login: la web fija `X-Forwarded-For` con la IP del socket (`apps/web/server.mjs`) y la API confía solo en proxies locales; el límite "por cuenta" se aplica solo al login. Comprobado: rotar `X-Forwarded-For` ya no salta el límite (401×5, 429).
2. Web y API escuchan en 127.0.0.1 (la IP de red no responde) y Swagger no se monta en producción. Sin cambios en el firewall.
3. Movimientos de producto con el scope de OT del mecánico.
4. Devoluciones rechazadas (409) con la OT en calidad, cerrada o anulada; el botón se oculta.
5. No se anula una OT con factura emitida sin rectificar; no se emite una factura ordinaria de una OT que no esté completada o entregada.
6. Cantidades positivas en facturas ordinarias y presupuestos; negativas solo en rectificativas (422).
7. El esquema de producto ya no tiene valores por defecto que la edición repusiera.
8. Byte nulo → 400, número de OT enorme → sin resultado, importe de línea por encima de 10⁹ → 400.
9. Emisión: bloquea la factura (`FOR UPDATE`) y comprueba que las líneas no han cambiado.

Pendiente entonces y hecho el 25/12/2026 (ADR 0080): CSP completa, cabeceras de seguridad en la API, imagen Docker sin root, contador global por email además del de email+IP.
