-- Partes de trabajo de la flota: para quién es, fotos, firma del cliente y factura (docs/adr/0051).
ALTER TABLE "MachineIntervention" ADD COLUMN "customerId" UUID;
ALTER TABLE "MachineIntervention" ADD CONSTRAINT "MachineIntervention_organizationId_customerId_fkey" FOREIGN KEY ("organizationId", "customerId") REFERENCES "Customer"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Los trabajos ya apuntados: el cliente del contrato que cubría ese día.
UPDATE "MachineIntervention" i SET "customerId" = c."customerId"
FROM "FleetContract" c
WHERE c."organizationId" = i."organizationId" AND c."machineId" = i."machineId" AND c.status IN ('ACTIVE', 'CLOSED')
  AND c."startDate" <= COALESCE(i."completedAt", i."createdAt")::date
  AND COALESCE(c."closedAt"::date, c."endDate", 'infinity'::date) >= COALESCE(i."completedAt", i."createdAt")::date;

ALTER TABLE "Attachment" ADD COLUMN "interventionId" UUID;
ALTER TABLE "Attachment" ADD CONSTRAINT "Attachment_organizationId_interventionId_fkey" FOREIGN KEY ("organizationId", "interventionId") REFERENCES "MachineIntervention"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "Attachment_organizationId_interventionId_idx" ON "Attachment"("organizationId", "interventionId");
ALTER TABLE "Attachment" DROP CONSTRAINT "Attachment_one_owner";
ALTER TABLE "Attachment" ADD CONSTRAINT "Attachment_one_owner" CHECK (num_nonnulls("workOrderId", "vehicleId", "interventionId") = 1);

ALTER TABLE "Invoice" ADD COLUMN "interventionId" UUID;
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_organizationId_interventionId_fkey" FOREIGN KEY ("organizationId", "interventionId") REFERENCES "MachineIntervention"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "Invoice_organizationId_interventionId_idx" ON "Invoice"("organizationId", "interventionId");
CREATE UNIQUE INDEX "Invoice_one_per_intervention" ON "Invoice" ("organizationId", "interventionId") WHERE "rectifiesId" IS NULL;

CREATE TABLE "MachineInterventionSignature" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "interventionId" UUID NOT NULL,
    "signerName" TEXT NOT NULL,
    "signerTaxId" TEXT,
    "remarks" TEXT,
    "terms" TEXT NOT NULL,
    "image" BYTEA NOT NULL,
    "signedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdByUserId" UUID NOT NULL,
    CONSTRAINT "MachineInterventionSignature_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "MachineInterventionSignature_image_check" CHECK (octet_length("image") BETWEEN 100 AND 300000)
);
CREATE UNIQUE INDEX "MachineInterventionSignature_organizationId_interventionId_key" ON "MachineInterventionSignature"("organizationId", "interventionId");
ALTER TABLE "MachineInterventionSignature" ADD CONSTRAINT "MachineInterventionSignature_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "MachineInterventionSignature" ADD CONSTRAINT "MachineInterventionSignature_organizationId_interventionId_fkey" FOREIGN KEY ("organizationId", "interventionId") REFERENCES "MachineIntervention"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "MachineInterventionSignature" ADD CONSTRAINT "MachineInterventionSignature_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE TRIGGER "MachineInterventionSignature_immutable" BEFORE UPDATE OR DELETE ON "MachineInterventionSignature"
  FOR EACH ROW EXECUTE FUNCTION immutable_row();
