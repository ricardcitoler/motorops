# Auditoría y seguridad

## Registro de auditoría

Las operaciones críticas (accesos y contraseñas que pone un administrador, correcciones de tiempo, emisiones, regularizaciones de stock, consultas de datos sensibles...) quedan en un registro de auditoría: quién lo hizo, cuándo, sobre qué y, si aplica, el motivo y los valores antes/después. Solo Administrador puede verlo.

![Listado de auditoría, con el motivo y el detalle de cada operación](/wiki/auditoria.png)

## Aislamiento entre talleres

Un usuario puede pertenecer a varios talleres, pero el taller activo siempre sale de su sesión, nunca de lo que pida el navegador. Cada tabla de negocio lleva ese taller en su clave, así que pedir el id de un recurso de otro taller da el mismo resultado que uno que no existe: un error 404, nunca una filtración de datos ajenos.

Si al dar un acceso el email ya tiene cuenta en otro taller, queda **Pendiente de confirmar**: esa persona recibe un correo y entra cuando elige una contraseña nueva, que será la misma para todos sus talleres. El enlace dura siete días y se puede reenviar desde **Trabajadores › Accesos**. Hasta entonces solo se ve su email.

## Permisos por rol

Cada acción tiene su propio permiso (ver `PERMISSIONS` en `packages/shared`), y una ruta de la API sin un permiso declarado queda **denegada por defecto**. La web solo oculta lo que el rol no puede hacer; quien decide de verdad es siempre la API.

Además de los roles de serie, cada taller crea los suyos con los permisos que elija. Nadie puede dar un permiso que no tiene, y quien no tiene «Ver todas las órdenes del taller» solo ve las que le han asignado.

## Contraseñas, sesión y CSRF

Sesión guardada en el servidor (PostgreSQL), cookie segura de solo lectura por el navegador, contraseñas con una función resistente a fuerza bruta (no en texto plano ni con un hash reversible) y protección contra CSRF en toda escritura. El inicio de sesión está limitado a 5 intentos cada 15 minutos por cuenta desde un mismo sitio, y a 50 por hora sumando todos los sitios. El enlace para recuperar la contraseña caduca en una hora y sirve una sola vez, y cambiar la contraseña cierra las demás sesiones y anula las claves de conexión (MCP) y los enlaces de recuperación pendientes. Si la pone un administrador, pasa lo mismo.

Si la sesión caduca mientras rellenas un formulario, al guardar se te pide la contraseña ahí mismo y se guarda lo que habías escrito.

## Navegador y correo

Las pantallas solo cargan programas del propio servidor y no pueden enviar datos a otra dirección ni abrirse dentro de otra web. El correo, cuando se configura un servidor de verdad, viaja siempre cifrado.

El enlace con el que un cliente ve su presupuesto deja de abrirse 90 días después de caducar o de contestarlo.

## Qué no se afirma

MotorOps es un proyecto de portfolio con datos ficticios. No afirma cumplimiento normativo (fiscal, de protección de datos ni de registro horario): el diseño sigue buenas prácticas razonables, pero una auditoría legal o una certificación quedan fuera de este proyecto. El detalle completo de la revisión de seguridad está en `docs/auditoria-seguridad.md` y `docs/seguridad.md`, dentro del repositorio.
