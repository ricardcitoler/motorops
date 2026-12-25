-- CreateEnum
CREATE TYPE "BookingStatus" AS ENUM ('PENDING', 'CONFIRMED', 'REJECTED');

-- CreateTable
CREATE TABLE "BookingSettings" (
    "organizationId" UUID NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "slug" TEXT NOT NULL,
    "slotMinutes" INTEGER NOT NULL DEFAULT 60,
    "morningFrom" TEXT NOT NULL DEFAULT '09:00',
    "morningUntil" TEXT NOT NULL DEFAULT '13:00',
    "afternoonFrom" TEXT,
    "afternoonUntil" TEXT,
    "weekDays" INTEGER NOT NULL DEFAULT 5,
    "noticeHours" INTEGER NOT NULL DEFAULT 24,
    "maxDays" INTEGER NOT NULL DEFAULT 30,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BookingSettings_pkey" PRIMARY KEY ("organizationId")
);

-- CreateTable
CREATE TABLE "BookingRequest" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "status" "BookingStatus" NOT NULL DEFAULT 'PENDING',
    "startAt" TIMESTAMP(3) NOT NULL,
    "endAt" TIMESTAMP(3) NOT NULL,
    "name" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "locale" TEXT NOT NULL DEFAULT 'es',
    "plate" TEXT NOT NULL,
    "make" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "decidedAt" TIMESTAMP(3),
    "decisionNote" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BookingRequest_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "BookingSettings_slug_key" ON "BookingSettings"("slug");

-- CreateIndex
CREATE INDEX "BookingRequest_organizationId_status_startAt_idx" ON "BookingRequest"("organizationId", "status", "startAt");

-- CreateIndex
CREATE UNIQUE INDEX "BookingRequest_organizationId_id_key" ON "BookingRequest"("organizationId", "id");

-- AddForeignKey
ALTER TABLE "BookingSettings" ADD CONSTRAINT "BookingSettings_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BookingRequest" ADD CONSTRAINT "BookingRequest_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;



-- SQL a mano (Prisma no lo expresa)
ALTER TABLE "BookingRequest" ADD CONSTRAINT "BookingRequest_end_after_start" CHECK ("endAt" > "startAt");
ALTER TABLE "BookingSettings" ADD CONSTRAINT "BookingSettings_ranges" CHECK ("slotMinutes" BETWEEN 15 AND 480 AND "weekDays" BETWEEN 5 AND 7 AND "maxDays" BETWEEN 1 AND 60 AND "noticeHours" >= 0);
