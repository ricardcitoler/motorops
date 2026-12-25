-- AlterEnum
ALTER TYPE "StockMovementType" ADD VALUE 'SUPPLIER_RETURN';

-- AlterTable
ALTER TABLE "DeliveryNote" ADD COLUMN     "returnOfId" UUID;

-- CreateIndex
CREATE INDEX "DeliveryNote_organizationId_returnOfId_idx" ON "DeliveryNote"("organizationId", "returnOfId");

-- AddForeignKey
ALTER TABLE "DeliveryNote" ADD CONSTRAINT "DeliveryNote_organizationId_returnOfId_fkey" FOREIGN KEY ("organizationId", "returnOfId") REFERENCES "DeliveryNote"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
