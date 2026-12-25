-- Recambios: marca, modelo, proveedor habitual (relación) y precio de compra de referencia.
ALTER TABLE "Product" ADD COLUMN "brand" TEXT;
ALTER TABLE "Product" ADD COLUMN "model" TEXT;
ALTER TABLE "Product" ADD COLUMN "supplierId" UUID;
ALTER TABLE "Product" ADD COLUMN "costPrice" DECIMAL(10,2);

-- El proveedor venía como texto libre: se enlaza con el proveedor del taller que se llame igual.
UPDATE "Product" p
SET "supplierId" = s.id
FROM "Supplier" s
WHERE s."organizationId" = p."organizationId" AND lower(s.name) = lower(trim(p."supplier"));

-- Lo que no casó con ningún proveedor se conserva como marca, que es lo que solía escribirse ahí.
UPDATE "Product" SET "brand" = "supplier" WHERE "supplierId" IS NULL AND "supplier" IS NOT NULL;

ALTER TABLE "Product" DROP COLUMN "supplier";

CREATE INDEX "Product_organizationId_supplierId_idx" ON "Product"("organizationId", "supplierId");
ALTER TABLE "Product" ADD CONSTRAINT "Product_organizationId_supplierId_fkey"
  FOREIGN KEY ("organizationId", "supplierId") REFERENCES "Supplier"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
