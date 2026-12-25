-- CreateEnum
CREATE TYPE "CourtesyVehicleStatus" AS ENUM ('ACTIVE', 'MAINTENANCE', 'RETIRED');

-- CreateEnum
CREATE TYPE "FuelType" AS ENUM ('PETROL', 'DIESEL', 'HYBRID', 'ELECTRIC', 'LPG');

-- CreateTable
CREATE TABLE "CourtesyVehicle" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "plate" TEXT NOT NULL,
    "vin" TEXT,
    "make" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "year" INTEGER,
    "fuelType" "FuelType",
    "odometer" INTEGER NOT NULL DEFAULT 0,
    "status" "CourtesyVehicleStatus" NOT NULL DEFAULT 'ACTIVE',
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CourtesyVehicle_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CourtesyLoan" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "courtesyVehicleId" UUID NOT NULL,
    "customerId" UUID NOT NULL,
    "workOrderId" UUID,
    "startAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expectedReturnAt" TIMESTAMP(3),
    "returnedAt" TIMESTAMP(3),
    "startOdometer" INTEGER NOT NULL,
    "endOdometer" INTEGER,
    "startFuel" INTEGER NOT NULL,
    "endFuel" INTEGER,
    "notes" TEXT,
    "returnNotes" TEXT,
    "openedById" UUID NOT NULL,
    "closedById" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CourtesyLoan_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CourtesyVehicle_organizationId_status_idx" ON "CourtesyVehicle"("organizationId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "CourtesyVehicle_organizationId_id_key" ON "CourtesyVehicle"("organizationId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "CourtesyVehicle_organizationId_plate_key" ON "CourtesyVehicle"("organizationId", "plate");

-- CreateIndex
CREATE INDEX "CourtesyLoan_organizationId_courtesyVehicleId_startAt_idx" ON "CourtesyLoan"("organizationId", "courtesyVehicleId", "startAt");

-- CreateIndex
CREATE INDEX "CourtesyLoan_organizationId_customerId_idx" ON "CourtesyLoan"("organizationId", "customerId");

-- CreateIndex
CREATE INDEX "CourtesyLoan_organizationId_workOrderId_idx" ON "CourtesyLoan"("organizationId", "workOrderId");

-- CreateIndex
CREATE UNIQUE INDEX "CourtesyLoan_organizationId_id_key" ON "CourtesyLoan"("organizationId", "id");

-- AddForeignKey
ALTER TABLE "CourtesyVehicle" ADD CONSTRAINT "CourtesyVehicle_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CourtesyLoan" ADD CONSTRAINT "CourtesyLoan_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CourtesyLoan" ADD CONSTRAINT "CourtesyLoan_organizationId_courtesyVehicleId_fkey" FOREIGN KEY ("organizationId", "courtesyVehicleId") REFERENCES "CourtesyVehicle"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CourtesyLoan" ADD CONSTRAINT "CourtesyLoan_organizationId_customerId_fkey" FOREIGN KEY ("organizationId", "customerId") REFERENCES "Customer"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CourtesyLoan" ADD CONSTRAINT "CourtesyLoan_organizationId_workOrderId_fkey" FOREIGN KEY ("organizationId", "workOrderId") REFERENCES "WorkOrder"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CourtesyLoan" ADD CONSTRAINT "CourtesyLoan_openedById_fkey" FOREIGN KEY ("openedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CourtesyLoan" ADD CONSTRAINT "CourtesyLoan_closedById_fkey" FOREIGN KEY ("closedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- VIN único por taller cuando existe, como en los vehículos de clientes.
CREATE UNIQUE INDEX "CourtesyVehicle_organizationId_vin_key" ON "CourtesyVehicle" ("organizationId", "vin") WHERE "vin" IS NOT NULL;

-- Un coche no se presta dos veces a la vez: los periodos [salida, vuelta) no se solapan, y un préstamo abierto llega hasta el infinito.
-- timestamp sin zona (Prisma DateTime), por eso tsrange y no tstzrange (ver docs/adr/0002).
ALTER TABLE "CourtesyLoan" ADD CONSTRAINT "CourtesyLoan_vehicle_no_overlap"
  EXCLUDE USING gist ("organizationId" WITH =, "courtesyVehicleId" WITH =, tsrange("startAt", COALESCE("returnedAt", 'infinity'::timestamp), '[)') WITH &&);

ALTER TABLE "CourtesyLoan" ADD CONSTRAINT "CourtesyLoan_return_after_start" CHECK ("returnedAt" IS NULL OR "returnedAt" > "startAt");
ALTER TABLE "CourtesyLoan" ADD CONSTRAINT "CourtesyLoan_expected_after_start" CHECK ("expectedReturnAt" IS NULL OR "expectedReturnAt" > "startAt");
ALTER TABLE "CourtesyLoan" ADD CONSTRAINT "CourtesyLoan_odometer_forward" CHECK ("endOdometer" IS NULL OR "endOdometer" >= "startOdometer");
ALTER TABLE "CourtesyLoan" ADD CONSTRAINT "CourtesyLoan_fuel_range" CHECK ("startFuel" BETWEEN 0 AND 100 AND ("endFuel" IS NULL OR "endFuel" BETWEEN 0 AND 100));
-- Cerrado del todo o abierto del todo: la vuelta lleva kilómetros y combustible.
ALTER TABLE "CourtesyLoan" ADD CONSTRAINT "CourtesyLoan_return_complete" CHECK (("returnedAt" IS NULL) = ("endOdometer" IS NULL) AND ("returnedAt" IS NULL) = ("endFuel" IS NULL));
