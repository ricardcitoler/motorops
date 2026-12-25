-- AlterTable
ALTER TABLE "StaffNotice" ADD COLUMN     "dedupeKey" TEXT;

-- CreateTable
CREATE TABLE "StaffNoticeMute" (
    "organizationId" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StaffNoticeMute_pkey" PRIMARY KEY ("organizationId","kind")
);

-- CreateIndex
CREATE UNIQUE INDEX "StaffNotice_membershipId_dedupeKey_key" ON "StaffNotice"("membershipId", "dedupeKey");

-- AddForeignKey
ALTER TABLE "StaffNoticeMute" ADD CONSTRAINT "StaffNoticeMute_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

