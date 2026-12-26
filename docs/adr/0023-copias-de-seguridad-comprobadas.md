# ADR 0023: copias de seguridad comprobadas

**Castellano** · [English](../en/adr/0023-copias-de-seguridad-comprobadas.md)

Fecha: 2026-12-25. Estado: aceptada.

## Contexto

Todo está en una sola base PostgreSQL, también las fotos y los PDF. Hasta ahora la copia dependía de que alguien programara una tarea por su cuenta, y una copia que nadie ha restaurado puede no servir el día que hace falta.

## Decisión

- **Un servicio `backup` junto a la app** (`infra/docker-compose.app.yml`, `infra/backup.sh`), con la misma imagen de PostgreSQL que la base: trae el `pg_dump` de su versión y no hay que instalar nada.
- **Una copia al día** a partir de las 3:00 y, si a esa hora el equipo estaba apagado, en cuanto se enciende. La primera se hace al instalarlo. Si falla, se reintenta cada hora.
- **Una copia solo cuenta si se ha podido restaurar.** Cada volcado se restaura en un PostgreSQL temporal dentro del propio contenedor, sin red, y se comparan las filas de cada tabla. Como la app sigue funcionando mientras tanto, cada tabla debe quedar entre lo que había antes y lo que había después de copiar. Hasta entonces el archivo es un `.partial` que se borra.
- **Se guardan las 30 últimas buenas, por número y no por fecha:** si las copias empiezan a fallar, las buenas no van desapareciendo.
- **Restaurar crea siempre una base nueva.** Nunca se escribe sobre la que está en uso; cambiar a la restaurada es un paso aparte y se puede deshacer.
- **La carpeta se elige con la ventana de Windows** (`infra/backup-folder.mjs`, con doble clic en `Elegir carpeta de copias.cmd` o `pnpm backup:folder`). No se elige desde la web: el navegador no puede abrir las carpetas del servidor y la app, en contenedores, solo ve las que Docker le monta; montarle los discos enteros dejaría a cualquier administrador de un taller recorrer el equipo. El selector guarda `BACKUP_DIR` en `.env`, se lleva las copias que ya hay y hace una; si falla, deja la carpeta de antes.
- **El botón de Ajustes abre esa misma ventana** con un enlace `motorops-backups:` que el selector registra para el usuario de Windows (`HKCU\Software\Classes`) la primera vez que se usa, o con `pnpm backup:folder --connect`. La web no gana ningún permiso: solo sale en el propio ordenador (`localhost`), la orden es fija y no recibe nada de lo que diga el enlace, así que otra página solo podría hacer aparecer la ventana, donde decide la persona. Si se mueve la carpeta del programa, basta con repetir el doble clic. Mientras no está conectado, o desde otro equipo, Ajustes enseña los pasos y la ruta exacta (`BackupStatus.program`), que ve quien gestiona los ajustes, como ya veía la de las copias.
- **El estado se ve en la aplicación** (`BackupStatus`, una fila que escribe el servicio): en Ajustes siempre y en el inicio, a quien gestiona los ajustes, si pasan 48 horas sin una copia buena o si nadie ha elegido carpeta.

## Consecuencias

- Por defecto las copias van a la carpeta `backups` del mismo equipo. Protegen de un borrado o de un error, **no de que se rompa el disco o se pierda el equipo**: para eso, hay que elegir otro disco o una carpeta que se sincronice. Mientras no se elija, el inicio y Ajustes dicen que no hay lugar para las copias, aunque se sigan haciendo en `backups`: peor sería no tener ninguna. No se comprueba en qué disco está la carpeta elegida, porque una sincronizada puede estar en el mismo.
- Las copias llevan todos los datos de los clientes y no van cifradas: hay que guardarlas con el mismo cuidado que la base.
- El `.env` no va en la copia. Sin su `AI_SECRET_KEY`, los talleres tendrían que volver a poner su clave de IA.
- Se puede perder como mucho el trabajo de un día. Para menos, haría falta archivar el WAL.
- La comprobación necesita, mientras dura, tanto disco temporal como ocupa la base.
