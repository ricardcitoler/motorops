-- Avisos a clientes (docs/adr/0009): plantillas, reglas, consentimientos y la outbox MessageDelivery, que sustituye a EmailDelivery.
-- CreateEnum
CREATE TYPE "Channel" AS ENUM ('EMAIL', 'WHATSAPP');

-- CreateEnum
CREATE TYPE "NotificationCategory" AS ENUM ('APPOINTMENTS', 'VEHICLE_STATUS', 'QUOTES', 'BILLING', 'MAINTENANCE', 'FEEDBACK', 'PROMOTIONS');

-- CreateEnum
CREATE TYPE "NotificationTrigger" AS ENUM ('EVENT', 'OFFSET', 'MANUAL');

-- CreateEnum
CREATE TYPE "ConsentSource" AS ENUM ('DESK', 'TABLET_SIGNATURE', 'LINK', 'UNSUBSCRIBE', 'IMPORT');

-- CreateEnum
CREATE TYPE "DeliveryStatus" AS ENUM ('SCHEDULED', 'PENDING', 'SENDING', 'SENT', 'DELIVERED', 'READ', 'FAILED', 'CANCELLED', 'SKIPPED');

-- AlterTable
ALTER TABLE "Customer" ADD COLUMN     "locale" TEXT NOT NULL DEFAULT 'es',
ADD COLUMN     "preferredChannel" "Channel";

-- AlterTable
ALTER TABLE "Organization" ADD COLUMN     "notificationDefaultsAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "MessageTemplate" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "type" TEXT NOT NULL,
    "channel" "Channel" NOT NULL,
    "locale" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "subject" TEXT,
    "body" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "waTemplateName" TEXT,
    "waStatus" TEXT,
    "waCategory" TEXT,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MessageTemplate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "NotificationRule" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "type" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "trigger" "NotificationTrigger" NOT NULL,
    "offsetMinutes" INTEGER,
    "primaryChannel" "Channel" NOT NULL,
    "primaryTemplateId" UUID NOT NULL,
    "fallbackChannel" "Channel",
    "fallbackTemplateId" UUID,
    "sendFrom" TEXT,
    "sendUntil" TEXT,
    "skipWeekends" BOOLEAN NOT NULL DEFAULT false,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "NotificationRule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CustomerChannelConsent" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "customerId" UUID NOT NULL,
    "channel" "Channel" NOT NULL,
    "category" "NotificationCategory" NOT NULL,
    "allowed" BOOLEAN NOT NULL,
    "source" "ConsentSource" NOT NULL,
    "recordedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "recordedById" UUID,

    CONSTRAINT "CustomerChannelConsent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CustomerRuleOverride" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "customerId" UUID NOT NULL,
    "ruleId" UUID NOT NULL,
    "enabled" BOOLEAN NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CustomerRuleOverride_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MessageDelivery" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "channel" "Channel" NOT NULL,
    "type" TEXT NOT NULL,
    "ruleId" UUID,
    "templateId" UUID,
    "templateVersion" INTEGER,
    "customerId" UUID,
    "dedupeKey" TEXT NOT NULL,
    "to" TEXT,
    "subject" TEXT,
    "body" TEXT,
    "variables" JSONB,
    "attachments" JSONB,
    "scheduledFor" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "status" "DeliveryStatus" NOT NULL DEFAULT 'PENDING',
    "skipReason" TEXT,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "lastError" TEXT,
    "providerMessageId" TEXT,
    "sentAt" TIMESTAMP(3),
    "deliveredAt" TIMESTAMP(3),
    "readAt" TIMESTAMP(3),
    "appointmentId" UUID,
    "workOrderId" UUID,
    "quoteId" UUID,
    "invoiceId" UUID,
    "vehicleId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MessageDelivery_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "MessageTemplate_organizationId_type_channel_idx" ON "MessageTemplate"("organizationId", "type", "channel");

-- CreateIndex
CREATE UNIQUE INDEX "MessageTemplate_organizationId_id_key" ON "MessageTemplate"("organizationId", "id");

-- CreateIndex
CREATE INDEX "NotificationRule_organizationId_type_idx" ON "NotificationRule"("organizationId", "type");

-- CreateIndex
CREATE UNIQUE INDEX "NotificationRule_organizationId_id_key" ON "NotificationRule"("organizationId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "CustomerChannelConsent_organizationId_customerId_channel_ca_key" ON "CustomerChannelConsent"("organizationId", "customerId", "channel", "category");

-- CreateIndex
CREATE UNIQUE INDEX "CustomerRuleOverride_organizationId_customerId_ruleId_key" ON "CustomerRuleOverride"("organizationId", "customerId", "ruleId");

-- CreateIndex
CREATE INDEX "MessageDelivery_status_scheduledFor_idx" ON "MessageDelivery"("status", "scheduledFor");

-- CreateIndex
CREATE INDEX "MessageDelivery_organizationId_createdAt_idx" ON "MessageDelivery"("organizationId", "createdAt");

-- CreateIndex
CREATE INDEX "MessageDelivery_organizationId_customerId_createdAt_idx" ON "MessageDelivery"("organizationId", "customerId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "MessageDelivery_organizationId_dedupeKey_key" ON "MessageDelivery"("organizationId", "dedupeKey");

-- AddForeignKey
ALTER TABLE "MessageTemplate" ADD CONSTRAINT "MessageTemplate_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NotificationRule" ADD CONSTRAINT "NotificationRule_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NotificationRule" ADD CONSTRAINT "NotificationRule_organizationId_primaryTemplateId_fkey" FOREIGN KEY ("organizationId", "primaryTemplateId") REFERENCES "MessageTemplate"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NotificationRule" ADD CONSTRAINT "NotificationRule_organizationId_fallbackTemplateId_fkey" FOREIGN KEY ("organizationId", "fallbackTemplateId") REFERENCES "MessageTemplate"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CustomerChannelConsent" ADD CONSTRAINT "CustomerChannelConsent_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CustomerChannelConsent" ADD CONSTRAINT "CustomerChannelConsent_organizationId_customerId_fkey" FOREIGN KEY ("organizationId", "customerId") REFERENCES "Customer"("organizationId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CustomerChannelConsent" ADD CONSTRAINT "CustomerChannelConsent_recordedById_fkey" FOREIGN KEY ("recordedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CustomerRuleOverride" ADD CONSTRAINT "CustomerRuleOverride_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CustomerRuleOverride" ADD CONSTRAINT "CustomerRuleOverride_organizationId_customerId_fkey" FOREIGN KEY ("organizationId", "customerId") REFERENCES "Customer"("organizationId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CustomerRuleOverride" ADD CONSTRAINT "CustomerRuleOverride_organizationId_ruleId_fkey" FOREIGN KEY ("organizationId", "ruleId") REFERENCES "NotificationRule"("organizationId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MessageDelivery" ADD CONSTRAINT "MessageDelivery_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MessageDelivery" ADD CONSTRAINT "MessageDelivery_organizationId_ruleId_fkey" FOREIGN KEY ("organizationId", "ruleId") REFERENCES "NotificationRule"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MessageDelivery" ADD CONSTRAINT "MessageDelivery_organizationId_templateId_fkey" FOREIGN KEY ("organizationId", "templateId") REFERENCES "MessageTemplate"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MessageDelivery" ADD CONSTRAINT "MessageDelivery_organizationId_customerId_fkey" FOREIGN KEY ("organizationId", "customerId") REFERENCES "Customer"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MessageDelivery" ADD CONSTRAINT "MessageDelivery_organizationId_appointmentId_fkey" FOREIGN KEY ("organizationId", "appointmentId") REFERENCES "Appointment"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MessageDelivery" ADD CONSTRAINT "MessageDelivery_organizationId_workOrderId_fkey" FOREIGN KEY ("organizationId", "workOrderId") REFERENCES "WorkOrder"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MessageDelivery" ADD CONSTRAINT "MessageDelivery_organizationId_quoteId_fkey" FOREIGN KEY ("organizationId", "quoteId") REFERENCES "Quote"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MessageDelivery" ADD CONSTRAINT "MessageDelivery_organizationId_invoiceId_fkey" FOREIGN KEY ("organizationId", "invoiceId") REFERENCES "Invoice"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MessageDelivery" ADD CONSTRAINT "MessageDelivery_organizationId_vehicleId_fkey" FOREIGN KEY ("organizationId", "vehicleId") REFERENCES "Vehicle"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Hecho a mano: lo que Prisma no expresa.

-- Una plantilla por defecto por tipo, canal e idioma.
CREATE UNIQUE INDEX "MessageTemplate_default_key" ON "MessageTemplate"("organizationId", "type", "channel", "locale") WHERE "isDefault";

ALTER TABLE "MessageTemplate" ADD CONSTRAINT "MessageTemplate_locale_check" CHECK ("locale" IN ('es', 'ca'));
ALTER TABLE "Customer" ADD CONSTRAINT "Customer_locale_check" CHECK ("locale" IN ('es', 'ca'));
ALTER TABLE "MessageTemplate" ADD CONSTRAINT "MessageTemplate_version_check" CHECK ("version" >= 1);
ALTER TABLE "MessageTemplate" ADD CONSTRAINT "MessageTemplate_subject_check" CHECK ("channel" <> 'EMAIL' OR "subject" IS NOT NULL);
ALTER TABLE "NotificationRule" ADD CONSTRAINT "NotificationRule_window_check"
  CHECK ("sendFrom" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' OR "sendFrom" IS NULL);
ALTER TABLE "NotificationRule" ADD CONSTRAINT "NotificationRule_until_check" CHECK ("sendUntil" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' OR "sendUntil" IS NULL);
ALTER TABLE "NotificationRule" ADD CONSTRAINT "NotificationRule_offset_check" CHECK ("trigger" <> 'OFFSET' OR "offsetMinutes" >= 0);
ALTER TABLE "NotificationRule" ADD CONSTRAINT "NotificationRule_fallback_check" CHECK (("fallbackChannel" IS NULL) = ("fallbackTemplateId" IS NULL) AND "fallbackChannel" IS DISTINCT FROM "primaryChannel");
ALTER TABLE "MessageDelivery" ADD CONSTRAINT "MessageDelivery_attempts_check" CHECK ("attempts" >= 0);

-- Los emails de la outbox antigua pasan a MessageDelivery sin perder filas (mismo id, misma dedupeKey).
INSERT INTO "MessageDelivery" (
  "id", "organizationId", "channel", "type", "customerId", "dedupeKey", "to", "subject", "attachments", "scheduledFor",
  "status", "attempts", "lastError", "providerMessageId", "sentAt", "invoiceId", "createdAt", "updatedAt"
)
SELECT e."id", e."organizationId", 'EMAIL', e."type", i."customerId", e."dedupeKey", e."to", e."subject",
  CASE WHEN e."invoiceId" IS NOT NULL THEN '[{"type":"INVOICE_PDF"}]'::jsonb END,
  e."createdAt", e."status"::text::"DeliveryStatus", e."attempts", e."lastError", e."providerMessageId", e."sentAt",
  e."invoiceId", e."createdAt", e."updatedAt"
FROM "EmailDelivery" e
LEFT JOIN "Invoice" i ON i."organizationId" = e."organizationId" AND i."id" = e."invoiceId";

DROP TABLE "EmailDelivery";
DROP TYPE "EmailStatus";
