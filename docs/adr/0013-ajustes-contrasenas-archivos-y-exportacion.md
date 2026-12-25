# ADR 0013: Ajustes, contraseñas, archivos y exportación

**Castellano** · [English](../en/adr/0013-ajustes-contrasenas-archivos-y-exportacion.md)

Estado: propuesta (pendiente de revisión de Ricard)

## Decisión

- **Ajustes** (`/organization`, permiso `settings.manage`): editan la fila `Organization`. No hace falta versionarlos: la
  factura ya copia los datos del emisor al emitirse y cada línea guarda su precio y su IVA. `AuditEvent` guarda lo que cambia.
- **Recuperar la contraseña**: la API solo crea la petición (`PasswordReset`) y responde siempre 204. El token lo genera el
  worker al enviar el email y en la base queda su SHA-256, así que no aparece en claro en ninguna tabla. Va en el fragmento
  del enlace (`/restablecer#…`), que el navegador no envía al servidor. Caduca en una hora y se marca como usado con un
  `UPDATE` atómico. Cambiar una contraseña, por cualquiera de las tres vías, borra las demás sesiones del usuario.
- **Fotos y archivos** (`Attachment`): cuelgan de una OT o de un vehículo (`CHECK`), con clave compuesta por taller. El tipo
  se deduce de los primeros bytes (JPG, PNG, WebP o PDF), nunca de lo que dice el navegador. El navegador reduce las fotos
  a 2.000 px y con ello les quita los metadatos, incluida la ubicación. Tope de 10 MB por archivo y 100 por OT o vehículo.
- El contenido se guarda **en PostgreSQL** (`bytea`) y no en disco ni en un almacén aparte: una sola copia de seguridad, sin
  archivos huérfanos y sin volumen compartido entre contenedores.
- **Tiempos a mano**: crear un fichaje o una sesión olvidados usa el permiso y la acción de auditoría de las correcciones
  (`time.correct`), con `before` a null. Los solapes los siguen impidiendo las restricciones de exclusión.
- **Exportar** (`/exportar/<listado>` en la web): recorre la misma consulta de la API que pinta la tabla, así que hereda
  filtros, permisos y aislamiento. CSV con `;`, coma decimal y BOM, para abrirlo con Excel en castellano. A los textos que
  Excel ejecutaría como fórmula se les antepone un apóstrofo.

## Consecuencias

- Con muchas fotos, la base y sus copias crecen: a unos 400 KB por foto, 1.000 órdenes con cinco fotos son unos 2 GB. Si
  pesan más que el resto, toca pasar el contenido a un almacén de objetos sin cambiar la API.
- Los PDF se guardan tal cual llegan, sin antivirus.
- El CSV se corta en 10.000 filas (1.000 fichajes) y lo avisa en la última línea.
