-- Hoja de revisión periódica de una carretilla, propia o de un cliente (docs/adr/0055).
CREATE TYPE "ReviewVerdict" AS ENUM ('FIT', 'UNFIT');
ALTER TABLE "Organization" ADD COLUMN "machineReviewSeq" INTEGER NOT NULL DEFAULT 0;
CREATE TABLE "MachineReview" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "number" INTEGER NOT NULL,
    "machineId" UUID,
    "vehicleId" UUID,
    "hourMeter" INTEGER,
    "checks" JSONB NOT NULL DEFAULT '[]',
    "remarks" TEXT,
    "verdict" "ReviewVerdict",
    "reviewedOn" DATE,
    "nextDueOn" DATE,
    "closedAt" TIMESTAMP(3),
    "createdByUserId" UUID NOT NULL,
    "closedByUserId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "MachineReview_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "MachineReview_one_target" CHECK (num_nonnulls("machineId", "vehicleId") = 1),
    CONSTRAINT "MachineReview_closed_check" CHECK (num_nonnulls("verdict", "reviewedOn", "closedAt", "closedByUserId") IN (0, 4))
);
CREATE UNIQUE INDEX "MachineReview_organizationId_id_key" ON "MachineReview"("organizationId", "id");
CREATE UNIQUE INDEX "MachineReview_organizationId_number_key" ON "MachineReview"("organizationId", "number");
CREATE INDEX "MachineReview_organizationId_nextDueOn_idx" ON "MachineReview"("organizationId", "nextDueOn");
-- Una sola hoja a medias por máquina (además, son los índices de su historial).
CREATE UNIQUE INDEX "MachineReview_open_machine_key" ON "MachineReview"("organizationId", "machineId") WHERE "closedAt" IS NULL AND "machineId" IS NOT NULL;
CREATE UNIQUE INDEX "MachineReview_open_vehicle_key" ON "MachineReview"("organizationId", "vehicleId") WHERE "closedAt" IS NULL AND "vehicleId" IS NOT NULL;
CREATE INDEX "MachineReview_organizationId_machineId_idx" ON "MachineReview"("organizationId", "machineId");
CREATE INDEX "MachineReview_organizationId_vehicleId_idx" ON "MachineReview"("organizationId", "vehicleId");
ALTER TABLE "MachineReview" ADD CONSTRAINT "MachineReview_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "MachineReview" ADD CONSTRAINT "MachineReview_organizationId_machineId_fkey" FOREIGN KEY ("organizationId", "machineId") REFERENCES "Machine"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "MachineReview" ADD CONSTRAINT "MachineReview_organizationId_vehicleId_fkey" FOREIGN KEY ("organizationId", "vehicleId") REFERENCES "Vehicle"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "MachineReview" ADD CONSTRAINT "MachineReview_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "MachineReview" ADD CONSTRAINT "MachineReview_closedByUserId_fkey" FOREIGN KEY ("closedByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
-- Una hoja terminada no se cambia ni se borra.
CREATE TRIGGER "MachineReview_immutable" BEFORE UPDATE OR DELETE ON "MachineReview"
  FOR EACH ROW WHEN (OLD."closedAt" IS NOT NULL) EXECUTE FUNCTION immutable_row();
