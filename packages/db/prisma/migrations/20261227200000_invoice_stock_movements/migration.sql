-- AlterTable
ALTER TABLE "DocumentLine" ADD COLUMN     "returnsToStock" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "StockMovement" ADD COLUMN     "invoiceId" UUID;

-- CreateIndex
CREATE INDEX "StockMovement_organizationId_invoiceId_idx" ON "StockMovement"("organizationId", "invoiceId");

-- AddForeignKey
ALTER TABLE "StockMovement" ADD CONSTRAINT "StockMovement_organizationId_invoiceId_fkey" FOREIGN KEY ("organizationId", "invoiceId") REFERENCES "Invoice"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

