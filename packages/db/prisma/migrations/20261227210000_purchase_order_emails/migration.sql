-- AlterTable
ALTER TABLE "MessageDelivery" ADD COLUMN     "purchaseOrderId" UUID;

-- AlterTable
ALTER TABLE "PurchaseOrder" ADD COLUMN     "pdf" BYTEA;

-- CreateIndex
CREATE INDEX "MessageDelivery_organizationId_purchaseOrderId_idx" ON "MessageDelivery"("organizationId", "purchaseOrderId");

-- AddForeignKey
ALTER TABLE "MessageDelivery" ADD CONSTRAINT "MessageDelivery_organizationId_purchaseOrderId_fkey" FOREIGN KEY ("organizationId", "purchaseOrderId") REFERENCES "PurchaseOrder"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

