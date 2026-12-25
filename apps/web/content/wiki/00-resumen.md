# MotorOps: qué es y cómo está hecho

MotorOps es un ERP para talleres mecánicos multi-taller: un mismo usuario puede trabajar en varios talleres con roles distintos, y cada pantalla y cada endpoint se recorta según el rol (Administrador, Recepción, Jefe de taller, Mecánico, Administración, Comercial).

![Panel de inicio, con los indicadores del mes y el estado de las OT abiertas](/wiki/dashboard.png)

## Los módulos

- **Agenda y planificación.** Citas, eventos y una vista de quién trabaja en qué, por día y por semana. Ver [Agenda y Google Calendar](./agenda).
- **Clientes y vehículos.** Ficha de cada cliente con sus vehículos y su historial de órdenes de trabajo; un vehículo puede existir sin cliente asignado. Ver [Clientes y vehículos](./clientes-y-vehiculos).
- **Órdenes de trabajo (OT).** El núcleo del taller: diagnóstico, aprobación del cliente, asignación de mecánicos, recambios y facturación. Ver [Órdenes de trabajo](./ordenes-de-trabajo).
- **Tiempos.** Fichajes (presencia) y sesiones de trabajo (tiempo imputado a una OT), separados. Ver [Tiempos y fichajes](./tiempos).
- **Inventario.** Recambios con stock físico y reservado, movimientos inmutables. Ver [Inventario](./inventario).
- **Compras.** Proveedores y pedidos, de borrador a recepción de mercancía. Ver [Compras](./compras).
- **Presupuestos y facturación.** Presupuestos versionados, facturas con numeración sin huecos, registro VeriFactu y firma del cliente en tablet. Ver [Presupuestos y facturación](./facturacion).
- **Comunicaciones.** Avisos automáticos al cliente (email y WhatsApp) con plantillas, reglas y consentimiento. Ver [Comunicaciones con el cliente](./comunicaciones).
- **Vehículos de sustitución.** Flota propia de cortesía que se presta mientras el coche del cliente está en el taller. Ver [Vehículos de sustitución](./sustitucion).
- **Flota de maquinaria.** Máquinas propias (carretillas, transpaletas...) en alquiler, venta, renting o leasing a clientes. Ver [Flota de maquinaria](./flota).
- **Catálogo de máquinas.** Las que se pueden ofrecer, con sus medidas y cuándo recomendar cada una. Ver [Catálogo](./catalogo).
- **Analítica.** Gráficos de facturación, clientes, vehículos, taller, equipo y compras. Ver [Analítica](./analitica).
- **Trabajadores.** Alta, coste por hora (solo visible para quien tiene permiso) y acceso a la aplicación.
- **Asistente de IA.** Pregunta por tus datos o por cómo se hace algo, y pide gráficos. Ver [Asistente de IA](./asistente).
- **Ajustes y cuenta.** Datos fiscales, tarifas y plazos del taller, y la contraseña de cada uno. Ver [Ajustes y tu cuenta](./ajustes-y-cuenta).
- **Panel y auditoría.** Indicadores del taller y registro de operaciones críticas. Ver [Auditoría y seguridad](./auditoria-seguridad).

## Qué toca hoy

El inicio empieza por el día: **entregas** prometidas para hoy o atrasadas y vehículos listos para recoger, **llamadas** por hacer con el teléfono a un toque, **piezas** que deberían llegar y **trabajos parados** con su motivo. Cada uno ve solo las listas que le tocan. Una llamada sale de la lista cuando el cliente contesta, se confirma la cita o se entrega el vehículo. Debajo quedan las cifras del mes, con su selector.

## Buscar y organizar los listados

Un cuadro de búsqueda en la barra lateral (también con **Ctrl/⌘+K**) busca a la vez en OT, clientes, vehículos, facturas, recambios, trabajadores y proveedores, y solo entre lo que el rol de quien busca puede ver. En cada listado, las columnas se pueden ordenar haciendo clic en su cabecera (un tercer clic quita el orden) y hay filtros de fecha y de importe. Más detalle en [Buscar, filtrar y ordenar](./buscar-y-filtrar).

## Cómo está construido (por si tienes que tocar el código)

- **Monorepo** con pnpm workspaces: `apps/web` (Next.js), `apps/api` (NestJS), `apps/worker` (envío de emails) y `packages/shared`/`packages/db` compartidos por los anteriores.
- **Una sola base de datos PostgreSQL** por despliegue. El taller activo sale siempre de la sesión del usuario, nunca de lo que mande el navegador: así un taller no puede ver ni tocar los datos de otro.
- **El histórico no se edita.** Los movimientos de stock, los cambios de estado de una OT y las facturas emitidas son inmutables; lo que se corrige, se corrige con un movimiento o un documento nuevo que lo compensa, y queda su rastro en la auditoría.
- **El dinero nunca es un `float`.** Viaja como texto decimal y se calcula con aritmética exacta.

Más detalle técnico en `docs/arquitectura.md` y en las decisiones de diseño (`docs/adr/`), dentro del repositorio.

## Despliegue y copias de seguridad

Cómo se guardan los datos, qué pasa si el servidor se cae y cómo se recuperan: ver [Despliegue, base de datos y copias de seguridad](./despliegue).

## Instalarla y usarla con mala conexión

En el móvil, la tablet o el ordenador puedes instalarla desde el menú del navegador (**Instalar aplicación** o **Añadir a pantalla de inicio**): se abre en su propia ventana. El navegador solo lo ofrece si la dirección empieza por https o es la de este mismo ordenador.

Si te quedas sin conexión al cambiar de página, verás un aviso y la página se abrirá sola cuando vuelva. Lo que estés escribiendo en un formulario no se borra si falla el envío: espera y vuelve a guardar.

## Avisos

La campana, junto al nombre del taller, dice lo que ha pasado y te toca a ti: un cliente contesta su presupuesto desde el
enlace, alguien pide cita por internet, te asignan un trabajo, se aprueba, llegan sus piezas, se queda en espera o está listo
para entregar. Cada aviso lleva a su orden (o a la agenda) y queda leído al abrirlo. No te avisa de lo que haces tú. Se
guardan 60 días. En **Comunicaciones**, **Al equipo**, se apagan los que no quieras en tu taller.
