-- CreateEnum
CREATE TYPE "InspectionResult" AS ENUM ('OK', 'SOON', 'URGENT');

-- AlterTable
ALTER TABLE "Attachment" ADD COLUMN     "inspectionItemId" UUID;

-- CreateTable
CREATE TABLE "Inspection" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "workOrderId" UUID NOT NULL,
    "finishedAt" TIMESTAMP(3),
    "finishedByUserId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Inspection_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InspectionItem" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "workOrderId" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "point" TEXT,
    "name" TEXT,
    "result" "InspectionResult",
    "note" TEXT,

    CONSTRAINT "InspectionItem_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Inspection_organizationId_workOrderId_key" ON "Inspection"("organizationId", "workOrderId");

-- CreateIndex
CREATE UNIQUE INDEX "InspectionItem_organizationId_workOrderId_id_key" ON "InspectionItem"("organizationId", "workOrderId", "id");

-- CreateIndex
CREATE INDEX "Attachment_organizationId_workOrderId_inspectionItemId_idx" ON "Attachment"("organizationId", "workOrderId", "inspectionItemId");

-- AddForeignKey
ALTER TABLE "Attachment" ADD CONSTRAINT "Attachment_organizationId_workOrderId_inspectionItemId_fkey" FOREIGN KEY ("organizationId", "workOrderId", "inspectionItemId") REFERENCES "InspectionItem"("organizationId", "workOrderId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Inspection" ADD CONSTRAINT "Inspection_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Inspection" ADD CONSTRAINT "Inspection_organizationId_workOrderId_fkey" FOREIGN KEY ("organizationId", "workOrderId") REFERENCES "WorkOrder"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Inspection" ADD CONSTRAINT "Inspection_finishedByUserId_fkey" FOREIGN KEY ("finishedByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InspectionItem" ADD CONSTRAINT "InspectionItem_organizationId_workOrderId_fkey" FOREIGN KEY ("organizationId", "workOrderId") REFERENCES "Inspection"("organizationId", "workOrderId") ON DELETE CASCADE ON UPDATE CASCADE;

-- A point is either one of the standard ones or one written by hand, never both or neither.
ALTER TABLE "InspectionItem" ADD CONSTRAINT "InspectionItem_point_or_name_check" CHECK (num_nonnulls("point", "name") = 1);
