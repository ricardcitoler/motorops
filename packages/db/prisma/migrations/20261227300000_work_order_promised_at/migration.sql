-- AlterTable
ALTER TABLE "WorkOrder" ADD COLUMN     "promisedAt" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX "WorkOrder_organizationId_promisedAt_idx" ON "WorkOrder"("organizationId", "promisedAt");
