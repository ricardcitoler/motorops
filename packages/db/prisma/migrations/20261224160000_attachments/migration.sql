-- Fotos y archivos de una OT o de un vehículo. Las claves compuestas impiden cruces entre talleres.
CREATE TABLE "Attachment" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "workOrderId" UUID,
    "vehicleId" UUID,
    "filename" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "data" BYTEA NOT NULL,
    "uploadedByUserId" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Attachment_pkey" PRIMARY KEY ("id"),
    -- Cuelga de una OT o de un vehículo, nunca de los dos ni de ninguno.
    CONSTRAINT "Attachment_one_owner" CHECK (num_nonnulls("workOrderId", "vehicleId") = 1)
);
CREATE INDEX "Attachment_organizationId_workOrderId_idx" ON "Attachment"("organizationId", "workOrderId");
CREATE INDEX "Attachment_organizationId_vehicleId_idx" ON "Attachment"("organizationId", "vehicleId");
ALTER TABLE "Attachment" ADD CONSTRAINT "Attachment_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Attachment" ADD CONSTRAINT "Attachment_organizationId_workOrderId_fkey" FOREIGN KEY ("organizationId", "workOrderId") REFERENCES "WorkOrder"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Attachment" ADD CONSTRAINT "Attachment_organizationId_vehicleId_fkey" FOREIGN KEY ("organizationId", "vehicleId") REFERENCES "Vehicle"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Attachment" ADD CONSTRAINT "Attachment_uploadedByUserId_fkey" FOREIGN KEY ("uploadedByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
-- Fotos y PDF ya vienen comprimidos: fuera de línea y sin intentar comprimirlos otra vez.
ALTER TABLE "Attachment" ALTER COLUMN "data" SET STORAGE EXTERNAL;
