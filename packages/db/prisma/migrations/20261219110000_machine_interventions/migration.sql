
-- CreateEnum
CREATE TYPE "InterventionKind" AS ENUM ('REPAIR', 'MAINTENANCE');

-- CreateEnum
CREATE TYPE "InterventionStatus" AS ENUM ('PLANNED', 'IN_PROGRESS', 'DONE', 'CANCELLED');

-- CreateEnum
CREATE TYPE "InterventionPlace" AS ENUM ('WORKSHOP', 'CUSTOMER_SITE', 'ROADSIDE');

-- AlterTable
ALTER TABLE "StockMovement" ADD COLUMN     "interventionId" UUID;

-- CreateTable
CREATE TABLE "MachineIntervention" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "number" INTEGER NOT NULL,
    "machineId" UUID NOT NULL,
    "kind" "InterventionKind" NOT NULL,
    "status" "InterventionStatus" NOT NULL DEFAULT 'PLANNED',
    "place" "InterventionPlace" NOT NULL DEFAULT 'WORKSHOP',
    "placeDetail" TEXT,
    "plannedFor" DATE,
    "startedAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "fault" TEXT NOT NULL,
    "work" TEXT,
    "reportedById" UUID,
    "reportedByName" TEXT,
    "hourMeter" INTEGER,
    "minutes" INTEGER,
    "externalCost" DECIMAL(12,2),
    "nextDueOn" DATE,
    "nextDueHours" INTEGER,
    "notes" TEXT,
    "createdById" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MachineIntervention_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MachineInterventionTechnician" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "interventionId" UUID NOT NULL,
    "employeeId" UUID NOT NULL,
    "minutes" INTEGER,

    CONSTRAINT "MachineInterventionTechnician_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MachineInterventionPart" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "interventionId" UUID NOT NULL,
    "productId" UUID NOT NULL,
    "quantity" DECIMAL(12,3) NOT NULL,
    "unitCost" DECIMAL(12,4),

    CONSTRAINT "MachineInterventionPart_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "MachineIntervention_organizationId_machineId_status_idx" ON "MachineIntervention"("organizationId", "machineId", "status");

-- CreateIndex
CREATE INDEX "MachineIntervention_organizationId_status_plannedFor_idx" ON "MachineIntervention"("organizationId", "status", "plannedFor");

-- CreateIndex
CREATE UNIQUE INDEX "MachineIntervention_organizationId_id_key" ON "MachineIntervention"("organizationId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "MachineIntervention_organizationId_number_key" ON "MachineIntervention"("organizationId", "number");

-- CreateIndex
CREATE UNIQUE INDEX "MachineInterventionTechnician_organizationId_id_key" ON "MachineInterventionTechnician"("organizationId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "MachineInterventionTechnician_organizationId_interventionId_key" ON "MachineInterventionTechnician"("organizationId", "interventionId", "employeeId");

-- CreateIndex
CREATE UNIQUE INDEX "MachineInterventionPart_organizationId_id_key" ON "MachineInterventionPart"("organizationId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "MachineInterventionPart_organizationId_interventionId_produ_key" ON "MachineInterventionPart"("organizationId", "interventionId", "productId");

-- AddForeignKey
ALTER TABLE "StockMovement" ADD CONSTRAINT "StockMovement_organizationId_interventionId_fkey" FOREIGN KEY ("organizationId", "interventionId") REFERENCES "MachineIntervention"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MachineIntervention" ADD CONSTRAINT "MachineIntervention_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MachineIntervention" ADD CONSTRAINT "MachineIntervention_organizationId_machineId_fkey" FOREIGN KEY ("organizationId", "machineId") REFERENCES "Machine"("organizationId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MachineIntervention" ADD CONSTRAINT "MachineIntervention_organizationId_reportedById_fkey" FOREIGN KEY ("organizationId", "reportedById") REFERENCES "Employee"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MachineIntervention" ADD CONSTRAINT "MachineIntervention_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MachineInterventionTechnician" ADD CONSTRAINT "MachineInterventionTechnician_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MachineInterventionTechnician" ADD CONSTRAINT "MachineInterventionTechnician_organizationId_interventionI_fkey" FOREIGN KEY ("organizationId", "interventionId") REFERENCES "MachineIntervention"("organizationId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MachineInterventionTechnician" ADD CONSTRAINT "MachineInterventionTechnician_organizationId_employeeId_fkey" FOREIGN KEY ("organizationId", "employeeId") REFERENCES "Employee"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MachineInterventionPart" ADD CONSTRAINT "MachineInterventionPart_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MachineInterventionPart" ADD CONSTRAINT "MachineInterventionPart_organizationId_interventionId_fkey" FOREIGN KEY ("organizationId", "interventionId") REFERENCES "MachineIntervention"("organizationId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MachineInterventionPart" ADD CONSTRAINT "MachineInterventionPart_organizationId_productId_fkey" FOREIGN KEY ("organizationId", "productId") REFERENCES "Product"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

