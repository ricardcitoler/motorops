# ADR 0023: Verified backups

[Castellano](../../adr/0023-copias-de-seguridad-comprobadas.md) · **English**

Date: 2026-12-25. Status: accepted.

## Context

Everything is in a single PostgreSQL database, photos and PDFs included. Until now the backup depended on someone scheduling a task on their own, and a backup nobody has restored may be useless the day it is needed.

## Decision

- **A `backup` service next to the app** (`infra/docker-compose.app.yml`, `infra/backup.sh`), with the same PostgreSQL image as the database: it brings its version's `pg_dump` and nothing needs to be installed.
- **One backup a day** from 3:00 and, if the machine was off at that time, as soon as it is turned on. The first is made on installing it. If it fails, it is retried every hour.
- **A backup only counts if it could be restored.** Each dump is restored into a temporary PostgreSQL inside the container itself, without a network, and the rows of each table are compared. As the app keeps running meanwhile, each table must fall between what there was before and what there was after copying. Until then the file is a `.partial` that gets deleted.
- **The last 30 good ones are kept, by number and not by date:** if backups start failing, the good ones do not gradually disappear.
- **Restoring always creates a new database.** It never writes over the one in use; switching to the restored one is a separate step and can be undone.
- **The folder is chosen with the Windows dialog** (`infra/backup-folder.mjs`, by double-clicking `Elegir carpeta de copias.cmd` or with `pnpm backup:folder`). It is not chosen from the web app: the browser cannot open the server's folders, and the app, in containers, only sees those Docker mounts for it; mounting whole disks would let any workshop administrator browse the machine. The picker saves `BACKUP_DIR` in `.env`, takes the existing backups along and makes one; if it fails, it leaves the previous folder.
- **The button in Settings opens that same dialog** through a `motorops-backups:` link that the chooser registers for the Windows user (`HKCU\Software\Classes`) the first time it is used, or with `pnpm backup:folder --connect`. The web app gains no permission: the button only shows on that same computer (`localhost`), the command is fixed and receives nothing the link says, so another page could at most make the dialog appear, where the person decides. If the program's folder is moved, repeating the double click is enough. While it is not connected, or from another machine, Settings shows the steps and the exact path (`BackupStatus.program`), seen by whoever manages the settings, as the backups' folder already was.
- **The status can be seen in the application** (`BackupStatus`, one row written by the service): always in Settings, and on the home page, for whoever manages the settings, if 48 hours pass without a good backup or nobody has chosen a folder.

## Consequences

- By default the backups go to the `backups` folder of the same machine. They protect against a deletion or a mistake, **not against the disk breaking or the machine being lost**: for that, choose another disk or a folder that is synchronized. Until one is chosen, the home page and Settings say there is no place for the backups, even though they are still made in `backups`: having none would be worse. Which disk the chosen folder is on is not checked, because a synchronized one may be on the same disk.
- The backups carry all the customers' data and are not encrypted: they must be kept with the same care as the database.
- The `.env` is not in the backup. Without its `AI_SECRET_KEY`, workshops would have to enter their AI key again.
- At most, one day's work can be lost. For less, the WAL would have to be archived.
- While it lasts, the check needs as much temporary disk as the database takes up.
