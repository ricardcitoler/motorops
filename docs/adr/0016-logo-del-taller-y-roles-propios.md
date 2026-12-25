# ADR 0016: Logo del taller y roles propios

**Castellano** · [English](../en/adr/0016-logo-del-taller-y-roles-propios.md)

Estado: propuesta (pendiente de revisión de Ricard)

## Decisión

- **Se comprueban permisos, no roles**: `can(quien, permiso)` recibe al usuario de la sesión (API) o `me` (web), que llevan
  ya sus `permissions`. La API los resuelve en cada petición, así que un cambio de rol se aplica al momento, sin volver a entrar.
- **Roles propios** (`CustomRole`): nombre y lista de permisos de un taller. Un acceso (`Membership`) tiene un rol de serie
  o uno propio, nunca los dos (`CHECK`). Los de serie siguen en código y no se editan: se copian.
- Lo que antes dependía de ser mecánico o recepción es ahora un permiso: `workOrders.viewAll` (sin él, solo se ven las OT
  asignadas; lo aplica `workOrderScope`) y `workOrders.deliver` (entregar el vehículo).
- **Nadie da más de lo que tiene**: quien gestiona accesos no puede crear, editar ni asignar un rol con un permiso que él no
  tiene, y solo un administrador toca a otro. `PERMISSION_REQUIRES` añade los permisos sin los que otro no sirve.
- Un taller no puede cambiar el nombre ni la contraseña de alguien que también entra en otro taller: la cuenta es de la persona.
- **Logo** (`OrganizationLogo`): uno por taller, en PostgreSQL y en su propia tabla para no leerlo con cada consulta del
  taller. El navegador lo reduce a 600 px y lo pasa a JPEG sobre blanco: se lee igual en claro y en oscuro, y es el formato
  que el generador de PDF comprueba al abrirlo. La API prueba a dibujarlo antes de guardarlo, para que un archivo roto no
  impida después emitir una factura.
- Sale en la barra lateral, en el presupuesto que abre el cliente y en facturas, contratos y resguardos. El PDF de una
  factura se guarda al emitirla, así que las anteriores no cambian; contratos y resguardos se generan al pedirlos y sí.

## Consecuencias

- Un permiso nuevo necesita su texto en `messages/*.json` (`permissions.items`); si falta, la web no compila. Los roles
  propios que ya existan no lo reciben solos.
- Los emails y WhatsApp no llevan el logo.
