-- Estado de las copias de seguridad (docs/adr/0023): una sola fila, que escribe infra/backup.sh.
CREATE TABLE "BackupStatus" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "lastOkAt" TIMESTAMP(3),
    "lastSize" BIGINT,
    "lastErrorAt" TIMESTAMP(3),

    CONSTRAINT "BackupStatus_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "BackupStatus_single_row" CHECK ("id" = 1)
);
