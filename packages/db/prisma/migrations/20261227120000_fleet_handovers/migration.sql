-- Entrega y devolución de alquiler con comprobación, fotos y firma, y la máquina «por revisar» al volver (docs/adr/0052).
ALTER TYPE "MachineStatus" ADD VALUE 'REVIEW' AFTER 'ON_CONTRACT';

CREATE TYPE "HandoverKind" AS ENUM ('DELIVERY', 'RETURN');
CREATE TABLE "FleetHandover" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "contractId" UUID NOT NULL,
    "kind" "HandoverKind" NOT NULL,
    "hourMeter" INTEGER,
    "checks" JSONB NOT NULL,
    "remarks" TEXT,
    "createdByUserId" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "signerName" TEXT,
    "signerTaxId" TEXT,
    "customerRemarks" TEXT,
    "terms" TEXT,
    "image" BYTEA,
    "signedAt" TIMESTAMP(3),
    CONSTRAINT "FleetHandover_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "FleetHandover_signature_check" CHECK (num_nonnulls("signerName", "terms", "image", "signedAt") IN (0, 4)),
    CONSTRAINT "FleetHandover_image_check" CHECK (octet_length("image") BETWEEN 100 AND 300000)
);
CREATE UNIQUE INDEX "FleetHandover_organizationId_id_key" ON "FleetHandover"("organizationId", "id");
CREATE UNIQUE INDEX "FleetHandover_organizationId_contractId_kind_key" ON "FleetHandover"("organizationId", "contractId", "kind");
ALTER TABLE "FleetHandover" ADD CONSTRAINT "FleetHandover_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "FleetHandover" ADD CONSTRAINT "FleetHandover_organizationId_contractId_fkey" FOREIGN KEY ("organizationId", "contractId") REFERENCES "FleetContract"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "FleetHandover" ADD CONSTRAINT "FleetHandover_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
-- Lo firmado no se cambia ni se borra.
CREATE TRIGGER "FleetHandover_immutable" BEFORE UPDATE OR DELETE ON "FleetHandover"
  FOR EACH ROW WHEN (OLD."signedAt" IS NOT NULL) EXECUTE FUNCTION immutable_row();

ALTER TABLE "Attachment" ADD COLUMN "handoverId" UUID;
ALTER TABLE "Attachment" ADD CONSTRAINT "Attachment_organizationId_handoverId_fkey" FOREIGN KEY ("organizationId", "handoverId") REFERENCES "FleetHandover"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "Attachment_organizationId_handoverId_idx" ON "Attachment"("organizationId", "handoverId");
ALTER TABLE "Attachment" DROP CONSTRAINT "Attachment_one_owner";
ALTER TABLE "Attachment" ADD CONSTRAINT "Attachment_one_owner" CHECK (num_nonnulls("workOrderId", "vehicleId", "interventionId", "handoverId") = 1);
