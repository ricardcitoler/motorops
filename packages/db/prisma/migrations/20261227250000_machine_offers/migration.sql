-- CreateEnum
CREATE TYPE "MachineOfferStatus" AS ENUM ('DRAFT', 'SENT', 'ACCEPTED', 'REJECTED');

-- AlterTable
ALTER TABLE "MessageDelivery" ADD COLUMN     "machineOfferId" UUID;

-- AlterTable
ALTER TABLE "Organization" ADD COLUMN     "machineOfferSeq" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "MachineOffer" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "number" INTEGER NOT NULL,
    "customerId" UUID NOT NULL,
    "status" "MachineOfferStatus" NOT NULL DEFAULT 'DRAFT',
    "validUntil" DATE NOT NULL,
    "notes" TEXT,
    "nextContactOn" DATE,
    "sentAt" TIMESTAMP(3),
    "decidedAt" TIMESTAMP(3),
    "decisionNote" TEXT,
    "pdf" BYTEA,
    "createdById" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MachineOffer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MachineOfferLine" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "offerId" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "modelId" UUID NOT NULL,
    "type" "ContractType" NOT NULL,
    "quantity" INTEGER NOT NULL DEFAULT 1,
    "amount" DECIMAL(12,2) NOT NULL,
    "billingPeriod" "BillingPeriod" NOT NULL,
    "months" INTEGER,
    "includesMaintenance" BOOLEAN NOT NULL DEFAULT false,
    "details" TEXT,

    CONSTRAINT "MachineOfferLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MachineOfferContact" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "offerId" UUID NOT NULL,
    "text" TEXT NOT NULL,
    "createdById" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MachineOfferContact_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "MachineOffer_organizationId_customerId_idx" ON "MachineOffer"("organizationId", "customerId");

-- CreateIndex
CREATE INDEX "MachineOffer_organizationId_status_nextContactOn_idx" ON "MachineOffer"("organizationId", "status", "nextContactOn");

-- CreateIndex
CREATE UNIQUE INDEX "MachineOffer_organizationId_id_key" ON "MachineOffer"("organizationId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "MachineOffer_organizationId_number_key" ON "MachineOffer"("organizationId", "number");

-- CreateIndex
CREATE INDEX "MachineOfferLine_organizationId_offerId_position_idx" ON "MachineOfferLine"("organizationId", "offerId", "position");

-- CreateIndex
CREATE INDEX "MachineOfferLine_organizationId_modelId_idx" ON "MachineOfferLine"("organizationId", "modelId");

-- CreateIndex
CREATE UNIQUE INDEX "MachineOfferLine_organizationId_id_key" ON "MachineOfferLine"("organizationId", "id");

-- CreateIndex
CREATE INDEX "MachineOfferContact_organizationId_offerId_createdAt_idx" ON "MachineOfferContact"("organizationId", "offerId", "createdAt");

-- CreateIndex
CREATE INDEX "MessageDelivery_organizationId_machineOfferId_idx" ON "MessageDelivery"("organizationId", "machineOfferId");

-- AddForeignKey
ALTER TABLE "MessageDelivery" ADD CONSTRAINT "MessageDelivery_organizationId_machineOfferId_fkey" FOREIGN KEY ("organizationId", "machineOfferId") REFERENCES "MachineOffer"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MachineOffer" ADD CONSTRAINT "MachineOffer_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MachineOffer" ADD CONSTRAINT "MachineOffer_organizationId_customerId_fkey" FOREIGN KEY ("organizationId", "customerId") REFERENCES "Customer"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MachineOffer" ADD CONSTRAINT "MachineOffer_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MachineOfferLine" ADD CONSTRAINT "MachineOfferLine_organizationId_offerId_fkey" FOREIGN KEY ("organizationId", "offerId") REFERENCES "MachineOffer"("organizationId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MachineOfferLine" ADD CONSTRAINT "MachineOfferLine_organizationId_modelId_fkey" FOREIGN KEY ("organizationId", "modelId") REFERENCES "CatalogModel"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MachineOfferContact" ADD CONSTRAINT "MachineOfferContact_organizationId_offerId_fkey" FOREIGN KEY ("organizationId", "offerId") REFERENCES "MachineOffer"("organizationId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MachineOfferContact" ADD CONSTRAINT "MachineOfferContact_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Lo que Prisma no expresa: cantidades, importes y plazos con sentido.
ALTER TABLE "MachineOfferLine" ADD CONSTRAINT "MachineOfferLine_values_check" CHECK ("quantity" > 0 AND "amount" >= 0 AND ("months" IS NULL OR "months" > 0));
