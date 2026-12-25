-- Si las copias se quedan en la carpeta por defecto, en el mismo disco que los datos (docs/adr/0023).
ALTER TABLE "BackupStatus" ADD COLUMN "sameDisk" BOOLEAN NOT NULL DEFAULT true;
