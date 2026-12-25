-- La carpeta elegida para las copias, o null si nadie la ha elegido (docs/adr/0023). Dice lo mismo que "sameDisk", y además cuál es.
ALTER TABLE "BackupStatus" ADD COLUMN "folder" TEXT, DROP COLUMN "sameDisk";
