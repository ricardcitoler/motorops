-- AlterTable
ALTER TABLE "Appointment" ADD COLUMN     "description" TEXT,
ADD COLUMN     "googleSync" BOOLEAN NOT NULL DEFAULT true;

-- AlterTable
ALTER TABLE "Invoice" ALTER COLUMN "workOrderId" DROP NOT NULL;

-- CreateTable
CREATE TABLE "CalendarEvent" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "location" TEXT,
    "startAt" TIMESTAMP(3) NOT NULL,
    "endAt" TIMESTAMP(3) NOT NULL,
    "googleSync" BOOLEAN NOT NULL DEFAULT true,
    "createdByUserId" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CalendarEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GoogleCalendarLink" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "googleEmail" TEXT,
    "refreshToken" TEXT NOT NULL,
    "syncAppointments" BOOLEAN NOT NULL DEFAULT true,
    "syncEvents" BOOLEAN NOT NULL DEFAULT true,
    "syncMaintenance" BOOLEAN NOT NULL DEFAULT false,
    "disconnectedAt" TIMESTAMP(3),
    "lastSyncAt" TIMESTAMP(3),
    "lastError" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "GoogleCalendarLink_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GoogleCalendarItem" (
    "linkId" UUID NOT NULL,
    "sourceId" UUID NOT NULL,
    "hash" TEXT NOT NULL,
    "endAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "GoogleCalendarItem_pkey" PRIMARY KEY ("linkId","sourceId")
);

-- CreateIndex
CREATE INDEX "CalendarEvent_organizationId_startAt_idx" ON "CalendarEvent"("organizationId", "startAt");

-- CreateIndex
CREATE UNIQUE INDEX "CalendarEvent_organizationId_id_key" ON "CalendarEvent"("organizationId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "GoogleCalendarLink_organizationId_userId_key" ON "GoogleCalendarLink"("organizationId", "userId");

-- AddForeignKey
ALTER TABLE "CalendarEvent" ADD CONSTRAINT "CalendarEvent_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CalendarEvent" ADD CONSTRAINT "CalendarEvent_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GoogleCalendarLink" ADD CONSTRAINT "GoogleCalendarLink_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GoogleCalendarLink" ADD CONSTRAINT "GoogleCalendarLink_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GoogleCalendarItem" ADD CONSTRAINT "GoogleCalendarItem_linkId_fkey" FOREIGN KEY ("linkId") REFERENCES "GoogleCalendarLink"("id") ON DELETE CASCADE ON UPDATE CASCADE;


ALTER TABLE "CalendarEvent" ADD CONSTRAINT "CalendarEvent_endAt_after_startAt" CHECK ("endAt" > "startAt");

-- Una factura hecha a mano no tiene vehículo: el texto por defecto del aviso deja de nombrarlo.
UPDATE "MessageTemplate" SET "body" = replace(replace("body",
  ' de la reparación de tu {{vehicle}} ({{plate}}), por un importe', ', por un importe'),
  ' de la reparació del teu {{vehicle}} ({{plate}}), per un import', ', per un import')
WHERE "type" = 'INVOICE_ISSUED';
