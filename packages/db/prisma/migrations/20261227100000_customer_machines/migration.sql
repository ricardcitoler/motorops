-- Máquinas de clientes (docs/adr/0050): sin matrícula, con número de serie y horas de uso.
CREATE TYPE "VehicleKind" AS ENUM ('VEHICLE', 'MACHINE');
ALTER TABLE "Vehicle" ADD COLUMN "kind" "VehicleKind" NOT NULL DEFAULT 'VEHICLE', ALTER COLUMN "plate" DROP NOT NULL;
ALTER TABLE "Vehicle" ADD CONSTRAINT "Vehicle_identity_check" CHECK ("plate" IS NOT NULL OR "vin" IS NOT NULL);

-- Dos fabricantes pueden repetir un número de serie corto: en las máquinas la marca cuenta.
DROP INDEX "Vehicle_organizationId_vin_key";
CREATE UNIQUE INDEX "Vehicle_organizationId_vin_key" ON "Vehicle"("organizationId", "vin") WHERE "vin" IS NOT NULL AND "kind" = 'VEHICLE';
CREATE UNIQUE INDEX "Vehicle_organizationId_serial_key" ON "Vehicle"("organizationId", lower("make"), "vin") WHERE "vin" IS NOT NULL AND "kind" = 'MACHINE';
