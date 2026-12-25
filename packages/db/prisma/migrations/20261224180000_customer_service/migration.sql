-- AlterEnum
ALTER TYPE "NotificationTrigger" ADD VALUE 'BEFORE';

-- AlterTable
ALTER TABLE "Appointment" ADD COLUMN     "employeeId" UUID,
ADD COLUMN     "liftId" UUID;

-- AlterTable
ALTER TABLE "AuditEvent" ALTER COLUMN "actorUserId" DROP NOT NULL;

-- AlterTable
ALTER TABLE "Organization" ADD COLUMN     "whatsappPhoneNumberId" TEXT;

-- AlterTable
ALTER TABLE "Quote" ADD COLUMN     "publicToken" TEXT;

-- AlterTable
ALTER TABLE "Vehicle" ADD COLUMN     "itvDueDate" DATE,
ADD COLUMN     "nextServiceDate" DATE;

-- AlterTable
ALTER TABLE "WorkOrderTransition" ALTER COLUMN "actorUserId" DROP NOT NULL;

-- CreateTable
CREATE TABLE "Lift" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Lift_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Lift_organizationId_id_key" ON "Lift"("organizationId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Lift_organizationId_name_key" ON "Lift"("organizationId", "name");

-- CreateIndex
CREATE INDEX "MessageDelivery_providerMessageId_idx" ON "MessageDelivery"("providerMessageId");

-- CreateIndex
CREATE UNIQUE INDEX "Organization_whatsappPhoneNumberId_key" ON "Organization"("whatsappPhoneNumberId");

-- CreateIndex
CREATE UNIQUE INDEX "Quote_publicToken_key" ON "Quote"("publicToken");

-- CreateIndex
CREATE INDEX "Vehicle_organizationId_itvDueDate_idx" ON "Vehicle"("organizationId", "itvDueDate");

-- CreateIndex
CREATE INDEX "Vehicle_organizationId_nextServiceDate_idx" ON "Vehicle"("organizationId", "nextServiceDate");

-- AddForeignKey
ALTER TABLE "Lift" ADD CONSTRAINT "Lift_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Appointment" ADD CONSTRAINT "Appointment_organizationId_liftId_fkey" FOREIGN KEY ("organizationId", "liftId") REFERENCES "Lift"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Appointment" ADD CONSTRAINT "Appointment_organizationId_employeeId_fkey" FOREIGN KEY ("organizationId", "employeeId") REFERENCES "Employee"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- SQL a mano (Prisma no lo expresa)

-- Un elevador no tiene dos citas vivas a la vez. Las anuladas y los no presentados lo dejan libre.
ALTER TABLE "Appointment" ADD CONSTRAINT "Appointment_lift_no_overlap"
  EXCLUDE USING gist ("organizationId" WITH =, "liftId" WITH =, tsrange("startAt", "endAt") WITH &&)
  WHERE ("liftId" IS NOT NULL AND status IN ('SCHEDULED', 'ARRIVED'));

-- Los presupuestos ya enviados y sin contestar reciben también su enlace (244 bits aleatorios).
UPDATE "Quote" SET "publicToken" = replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '') WHERE status = 'SENT';

-- Plantillas por defecto que el taller no ha editado: el presupuesto lleva su enlace y WhatsApp ya no pide contestar.
UPDATE "MessageTemplate" SET body = E'Hola, {{customerName}}:\n\nYa tienes el presupuesto {{quoteVersion}} de la {{workOrderCode}} para tu {{vehicle}} ({{plate}}): {{quoteTotal}}, IVA incluido. Es válido hasta el {{quoteValidUntil}}.\n\nPuedes verlo y aceptarlo aquí:\n{{quoteUrl}}\n\nSi tienes dudas, contesta a este correo o llámanos.\n\n{{workshopName}}' WHERE type = 'QUOTE_SENT' AND channel = 'EMAIL' AND version = 1 AND body = E'Hola, {{customerName}}:\n\nYa tienes el presupuesto {{quoteVersion}} de la {{workOrderCode}} para tu {{vehicle}} ({{plate}}): {{quoteTotal}}, IVA incluido. Es válido hasta el {{quoteValidUntil}}.\n\nPara aceptarlo, contesta a este correo o llámanos.\n\n{{workshopName}}';
UPDATE "MessageTemplate" SET body = E'Hola, {{customerName}}:\n\nJa tens el pressupost {{quoteVersion}} de l''{{workOrderCode}} per al teu {{vehicle}} ({{plate}}): {{quoteTotal}}, IVA inclòs. És vàlid fins al {{quoteValidUntil}}.\n\nPots veure''l i acceptar-lo aquí:\n{{quoteUrl}}\n\nSi tens dubtes, respon aquest correu o truca''ns.\n\n{{workshopName}}' WHERE type = 'QUOTE_SENT' AND channel = 'EMAIL' AND version = 1 AND body = E'Hola, {{customerName}}:\n\nJa tens el pressupost {{quoteVersion}} de l''{{workOrderCode}} per al teu {{vehicle}} ({{plate}}): {{quoteTotal}}, IVA inclòs. És vàlid fins al {{quoteValidUntil}}.\n\nPer acceptar-lo, respon aquest correu o truca''ns.\n\n{{workshopName}}';
UPDATE "MessageTemplate" SET body = E'Hola, {{customerName}}. Te confirmamos la cita para tu {{vehicle}} ({{plate}}) el {{appointmentDate}} a las {{appointmentTime}}. Si no puedes venir, llámanos, por favor. {{workshopName}}' WHERE type = 'APPOINTMENT_CONFIRMED' AND channel = 'WHATSAPP' AND version = 1 AND body = E'Hola, {{customerName}}. Te confirmamos la cita para tu {{vehicle}} ({{plate}}) el {{appointmentDate}} a las {{appointmentTime}}. Si no puedes venir, contesta a este mensaje. {{workshopName}}';
UPDATE "MessageTemplate" SET body = E'Hola, {{customerName}}. Et confirmem la cita per al teu {{vehicle}} ({{plate}}) el {{appointmentDate}} a les {{appointmentTime}}. Si no pots venir, truca''ns, si us plau. {{workshopName}}' WHERE type = 'APPOINTMENT_CONFIRMED' AND channel = 'WHATSAPP' AND version = 1 AND body = E'Hola, {{customerName}}. Et confirmem la cita per al teu {{vehicle}} ({{plate}}) el {{appointmentDate}} a les {{appointmentTime}}. Si no pots venir, respon aquest missatge. {{workshopName}}';

-- La aceptación la registra alguien del taller o la hace el propio cliente, que solo puede si tiene enlace.
ALTER TABLE "Quote" DROP CONSTRAINT "Quote_acceptance_check";
ALTER TABLE "Quote" ADD CONSTRAINT "Quote_acceptance_check"
  CHECK ("status" <> 'ACCEPTED' OR ("decidedAt" IS NOT NULL AND "acceptedByName" IS NOT NULL AND ("decidedByUserId" IS NOT NULL OR "publicToken" IS NOT NULL)));
