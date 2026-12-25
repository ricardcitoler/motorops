-- AlterEnum
ALTER TYPE "NotificationCategory" ADD VALUE 'SERVICE';

-- AlterTable
ALTER TABLE "MessageDelivery" ADD COLUMN     "broadcastId" UUID,
ADD COLUMN     "fallbackFrom" "Channel",
ADD COLUMN     "fallbackReason" TEXT;

-- CreateTable
CREATE TABLE "Broadcast" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "category" "NotificationCategory" NOT NULL,
    "subject" TEXT,
    "body" TEXT NOT NULL,
    "channel" "Channel" NOT NULL,
    "fallbackChannel" "Channel",
    "segment" TEXT NOT NULL,
    "recentMonths" INTEGER,
    "scheduledFor" TIMESTAMP(3) NOT NULL,
    "sendFrom" TEXT,
    "sendUntil" TEXT,
    "skipWeekends" BOOLEAN NOT NULL DEFAULT false,
    "cancelledAt" TIMESTAMP(3),
    "createdById" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Broadcast_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Broadcast_organizationId_scheduledFor_idx" ON "Broadcast"("organizationId", "scheduledFor");

-- CreateIndex
CREATE UNIQUE INDEX "Broadcast_organizationId_id_key" ON "Broadcast"("organizationId", "id");

-- AddForeignKey
ALTER TABLE "MessageDelivery" ADD CONSTRAINT "MessageDelivery_organizationId_broadcastId_fkey" FOREIGN KEY ("organizationId", "broadcastId") REFERENCES "Broadcast"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Broadcast" ADD CONSTRAINT "Broadcast_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Broadcast" ADD CONSTRAINT "Broadcast_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Segmentos que entiende la API (BROADCAST_SEGMENTS en packages/shared).
ALTER TABLE "Broadcast" ADD CONSTRAINT "Broadcast_segment_check" CHECK ("segment" IN ('ALL', 'OPEN_WORK_ORDER', 'RECENT', 'SELECTED'));
