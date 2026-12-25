-- CreateEnum
CREATE TYPE "MachineCategory" AS ENUM ('FORKLIFT', 'PALLET_TRUCK', 'STACKER', 'ELECTRIC_VEHICLE', 'ATTACHMENT', 'OTHER');

-- CreateEnum
CREATE TYPE "PowerSource" AS ENUM ('ELECTRIC', 'DIESEL', 'LPG', 'MANUAL');

-- CreateEnum
CREATE TYPE "MachineStatus" AS ENUM ('AVAILABLE', 'ON_CONTRACT', 'MAINTENANCE', 'SOLD', 'RETIRED');

-- CreateEnum
CREATE TYPE "ContractType" AS ENUM ('RENTAL', 'SALE', 'RENTING', 'LEASING');

-- CreateEnum
CREATE TYPE "ContractStatus" AS ENUM ('DRAFT', 'ACTIVE', 'CLOSED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "BillingPeriod" AS ENUM ('DAY', 'WEEK', 'MONTH', 'ONE_OFF');

-- AlterTable
ALTER TABLE "Organization" ADD COLUMN     "fleetContractSeq" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "Machine" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "category" "MachineCategory" NOT NULL,
    "make" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "serialNumber" TEXT,
    "year" INTEGER,
    "powerSource" "PowerSource",
    "capacityKg" INTEGER,
    "hourMeter" INTEGER,
    "acquisitionDate" DATE,
    "acquisitionCost" DECIMAL(12,2),
    "dailyRate" DECIMAL(10,2),
    "monthlyRate" DECIMAL(10,2),
    "notes" TEXT,
    "status" "MachineStatus" NOT NULL DEFAULT 'AVAILABLE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Machine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FleetContract" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "number" INTEGER NOT NULL,
    "machineId" UUID NOT NULL,
    "customerId" UUID NOT NULL,
    "type" "ContractType" NOT NULL,
    "status" "ContractStatus" NOT NULL DEFAULT 'DRAFT',
    "startDate" DATE NOT NULL,
    "endDate" DATE,
    "amount" DECIMAL(12,2) NOT NULL,
    "billingPeriod" "BillingPeriod" NOT NULL,
    "deposit" DECIMAL(12,2),
    "residualValue" DECIMAL(12,2),
    "financeCompany" TEXT,
    "includesMaintenance" BOOLEAN NOT NULL DEFAULT false,
    "hourMeterStart" INTEGER,
    "hourMeterEnd" INTEGER,
    "notes" TEXT,
    "activatedAt" TIMESTAMP(3),
    "closedAt" TIMESTAMP(3),
    "createdById" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FleetContract_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Machine_organizationId_status_idx" ON "Machine"("organizationId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "Machine_organizationId_id_key" ON "Machine"("organizationId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Machine_organizationId_code_key" ON "Machine"("organizationId", "code");

-- CreateIndex
CREATE INDEX "FleetContract_organizationId_machineId_idx" ON "FleetContract"("organizationId", "machineId");

-- CreateIndex
CREATE INDEX "FleetContract_organizationId_customerId_idx" ON "FleetContract"("organizationId", "customerId");

-- CreateIndex
CREATE INDEX "FleetContract_organizationId_status_endDate_idx" ON "FleetContract"("organizationId", "status", "endDate");

-- CreateIndex
CREATE UNIQUE INDEX "FleetContract_organizationId_id_key" ON "FleetContract"("organizationId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "FleetContract_organizationId_number_key" ON "FleetContract"("organizationId", "number");

-- AddForeignKey
ALTER TABLE "Machine" ADD CONSTRAINT "Machine_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FleetContract" ADD CONSTRAINT "FleetContract_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FleetContract" ADD CONSTRAINT "FleetContract_organizationId_machineId_fkey" FOREIGN KEY ("organizationId", "machineId") REFERENCES "Machine"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FleetContract" ADD CONSTRAINT "FleetContract_organizationId_customerId_fkey" FOREIGN KEY ("organizationId", "customerId") REFERENCES "Customer"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FleetContract" ADD CONSTRAINT "FleetContract_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Restricciones que Prisma no expresa (ver docs/adr/0010-*).

CREATE EXTENSION IF NOT EXISTS btree_gist;

-- Número de serie único por taller cuando existe.
CREATE UNIQUE INDEX "Machine_organizationId_serialNumber_key" ON "Machine"("organizationId", "serialNumber") WHERE "serialNumber" IS NOT NULL;

ALTER TABLE "Machine" ADD CONSTRAINT "Machine_figures_check"
  CHECK (("capacityKg" IS NULL OR "capacityKg" >= 0) AND ("hourMeter" IS NULL OR "hourMeter" >= 0)
     AND ("acquisitionCost" IS NULL OR "acquisitionCost" >= 0) AND ("dailyRate" IS NULL OR "dailyRate" >= 0) AND ("monthlyRate" IS NULL OR "monthlyRate" >= 0));

ALTER TABLE "FleetContract" ADD CONSTRAINT "FleetContract_figures_check"
  CHECK ("amount" >= 0 AND ("deposit" IS NULL OR "deposit" >= 0) AND ("residualValue" IS NULL OR "residualValue" >= 0)
     AND ("endDate" IS NULL OR "endDate" >= "startDate")
     AND ("hourMeterEnd" IS NULL OR "hourMeterStart" IS NULL OR "hourMeterEnd" >= "hourMeterStart"));

-- Una máquina no puede tener dos contratos vivos (borrador o activo) en fechas que se pisan; sin fin = abierto.
ALTER TABLE "FleetContract" ADD CONSTRAINT "FleetContract_machine_no_overlap"
  EXCLUDE USING gist ("organizationId" WITH =, "machineId" WITH =, daterange("startDate", "endDate", '[]') WITH &&)
  WHERE ("status" IN ('DRAFT', 'ACTIVE'));
