-- CreateEnum
CREATE TYPE "QuoteStatus" AS ENUM ('DRAFT', 'SENT', 'ACCEPTED', 'REJECTED');

-- CreateEnum
CREATE TYPE "InvoiceStatus" AS ENUM ('DRAFT', 'ISSUED');

-- CreateEnum
CREATE TYPE "LineKind" AS ENUM ('LABOR', 'PART', 'OTHER');

-- CreateEnum
CREATE TYPE "PaymentMethod" AS ENUM ('CASH', 'CARD', 'TRANSFER', 'OTHER');

-- CreateEnum
CREATE TYPE "EmailStatus" AS ENUM ('PENDING', 'SENDING', 'SENT', 'FAILED');

-- AlterTable
ALTER TABLE "Organization" ADD COLUMN     "address" TEXT,
ADD COLUMN     "defaultTaxRate" DECIMAL(5,2) NOT NULL DEFAULT 21,
ADD COLUMN     "email" TEXT,
ADD COLUMN     "laborRate" DECIMAL(10,2) NOT NULL DEFAULT 45,
ADD COLUMN     "legalName" TEXT,
ADD COLUMN     "paymentTermsDays" INTEGER NOT NULL DEFAULT 30,
ADD COLUMN     "quoteValidityDays" INTEGER NOT NULL DEFAULT 30;

-- CreateTable
CREATE TABLE "Quote" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "workOrderId" UUID NOT NULL,
    "version" INTEGER NOT NULL,
    "status" "QuoteStatus" NOT NULL DEFAULT 'DRAFT',
    "validUntil" TIMESTAMP(3),
    "subtotal" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "taxTotal" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "total" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "sentAt" TIMESTAMP(3),
    "decidedAt" TIMESTAMP(3),
    "acceptedByName" TEXT,
    "decisionNote" TEXT,
    "decidedByUserId" UUID,
    "createdByUserId" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Quote_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Invoice" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "workOrderId" UUID NOT NULL,
    "customerId" UUID NOT NULL,
    "status" "InvoiceStatus" NOT NULL DEFAULT 'DRAFT',
    "series" TEXT NOT NULL,
    "number" INTEGER,
    "issuedAt" TIMESTAMP(3),
    "dueDate" TIMESTAMP(3),
    "rectifiesId" UUID,
    "rectificationReason" TEXT,
    "subtotal" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "taxTotal" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "total" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "issuer" JSONB,
    "recipient" JSONB,
    "pdf" BYTEA,
    "createdByUserId" UUID NOT NULL,
    "issuedByUserId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Invoice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InvoiceSeries" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "lastNumber" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "InvoiceSeries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DocumentLine" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "quoteId" UUID,
    "invoiceId" UUID,
    "position" INTEGER NOT NULL,
    "kind" "LineKind" NOT NULL,
    "description" TEXT NOT NULL,
    "quantity" DECIMAL(12,3) NOT NULL,
    "unitPrice" DECIMAL(12,2) NOT NULL,
    "discountPct" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "taxRate" DECIMAL(5,2) NOT NULL,
    "net" DECIMAL(12,2) NOT NULL,
    "taskId" UUID,
    "productId" UUID,

    CONSTRAINT "DocumentLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Payment" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "invoiceId" UUID NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "method" "PaymentMethod" NOT NULL,
    "paidAt" TIMESTAMP(3) NOT NULL,
    "note" TEXT,
    "idempotencyKey" TEXT,
    "createdByUserId" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Payment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EmailDelivery" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "invoiceId" UUID,
    "type" TEXT NOT NULL,
    "dedupeKey" TEXT NOT NULL,
    "to" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "status" "EmailStatus" NOT NULL DEFAULT 'PENDING',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "lastError" TEXT,
    "providerMessageId" TEXT,
    "sentAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EmailDelivery_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Quote_organizationId_id_key" ON "Quote"("organizationId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Quote_organizationId_workOrderId_version_key" ON "Quote"("organizationId", "workOrderId", "version");

-- CreateIndex
CREATE INDEX "Invoice_organizationId_status_issuedAt_idx" ON "Invoice"("organizationId", "status", "issuedAt");

-- CreateIndex
CREATE INDEX "Invoice_organizationId_workOrderId_idx" ON "Invoice"("organizationId", "workOrderId");

-- CreateIndex
CREATE UNIQUE INDEX "Invoice_organizationId_id_key" ON "Invoice"("organizationId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Invoice_organizationId_series_number_key" ON "Invoice"("organizationId", "series", "number");

-- CreateIndex
CREATE UNIQUE INDEX "InvoiceSeries_organizationId_code_key" ON "InvoiceSeries"("organizationId", "code");

-- CreateIndex
CREATE INDEX "DocumentLine_organizationId_quoteId_idx" ON "DocumentLine"("organizationId", "quoteId");

-- CreateIndex
CREATE INDEX "DocumentLine_organizationId_invoiceId_idx" ON "DocumentLine"("organizationId", "invoiceId");

-- CreateIndex
CREATE INDEX "Payment_organizationId_invoiceId_idx" ON "Payment"("organizationId", "invoiceId");

-- CreateIndex
CREATE UNIQUE INDEX "Payment_organizationId_idempotencyKey_key" ON "Payment"("organizationId", "idempotencyKey");

-- CreateIndex
CREATE INDEX "EmailDelivery_status_updatedAt_idx" ON "EmailDelivery"("status", "updatedAt");

-- CreateIndex
CREATE UNIQUE INDEX "EmailDelivery_organizationId_dedupeKey_key" ON "EmailDelivery"("organizationId", "dedupeKey");

-- AddForeignKey
ALTER TABLE "Quote" ADD CONSTRAINT "Quote_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Quote" ADD CONSTRAINT "Quote_organizationId_workOrderId_fkey" FOREIGN KEY ("organizationId", "workOrderId") REFERENCES "WorkOrder"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Quote" ADD CONSTRAINT "Quote_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Quote" ADD CONSTRAINT "Quote_decidedByUserId_fkey" FOREIGN KEY ("decidedByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_organizationId_workOrderId_fkey" FOREIGN KEY ("organizationId", "workOrderId") REFERENCES "WorkOrder"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_organizationId_customerId_fkey" FOREIGN KEY ("organizationId", "customerId") REFERENCES "Customer"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_organizationId_rectifiesId_fkey" FOREIGN KEY ("organizationId", "rectifiesId") REFERENCES "Invoice"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_issuedByUserId_fkey" FOREIGN KEY ("issuedByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InvoiceSeries" ADD CONSTRAINT "InvoiceSeries_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DocumentLine" ADD CONSTRAINT "DocumentLine_organizationId_quoteId_fkey" FOREIGN KEY ("organizationId", "quoteId") REFERENCES "Quote"("organizationId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DocumentLine" ADD CONSTRAINT "DocumentLine_organizationId_invoiceId_fkey" FOREIGN KEY ("organizationId", "invoiceId") REFERENCES "Invoice"("organizationId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_organizationId_invoiceId_fkey" FOREIGN KEY ("organizationId", "invoiceId") REFERENCES "Invoice"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EmailDelivery" ADD CONSTRAINT "EmailDelivery_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EmailDelivery" ADD CONSTRAINT "EmailDelivery_organizationId_invoiceId_fkey" FOREIGN KEY ("organizationId", "invoiceId") REFERENCES "Invoice"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Restricciones que Prisma no expresa (ver docs/adr/0006).
ALTER TABLE "Organization" ADD CONSTRAINT "Organization_billing_check"
  CHECK ("laborRate" >= 0 AND "defaultTaxRate" BETWEEN 0 AND 100 AND "paymentTermsDays" >= 0 AND "quoteValidityDays" > 0);
ALTER TABLE "Quote" ADD CONSTRAINT "Quote_version_check" CHECK ("version" > 0);
ALTER TABLE "Quote" ADD CONSTRAINT "Quote_acceptance_check"
  CHECK ("status" <> 'ACCEPTED' OR ("decidedAt" IS NOT NULL AND "acceptedByName" IS NOT NULL AND "decidedByUserId" IS NOT NULL));
ALTER TABLE "DocumentLine" ADD CONSTRAINT "DocumentLine_parent_check" CHECK (num_nonnulls("quoteId", "invoiceId") = 1);
ALTER TABLE "DocumentLine" ADD CONSTRAINT "DocumentLine_values_check"
  CHECK ("quantity" <> 0 AND "unitPrice" >= 0 AND "discountPct" BETWEEN 0 AND 100 AND "taxRate" BETWEEN 0 AND 100);
ALTER TABLE "InvoiceSeries" ADD CONSTRAINT "InvoiceSeries_number_check" CHECK ("lastNumber" >= 0);
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_issued_check" CHECK (
  ("status" = 'DRAFT' AND "number" IS NULL AND "issuedAt" IS NULL)
  OR ("status" = 'ISSUED' AND "number" > 0 AND "issuedAt" IS NOT NULL AND "issuer" IS NOT NULL
      AND "recipient" IS NOT NULL AND "pdf" IS NOT NULL AND "issuedByUserId" IS NOT NULL));
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_rectification_check"
  CHECK (("rectifiesId" IS NULL) = ("rectificationReason" IS NULL));
-- Una factura ordinaria por OT y como mucho una rectificativa por factura.
CREATE UNIQUE INDEX "Invoice_one_per_work_order" ON "Invoice" ("organizationId", "workOrderId") WHERE "rectifiesId" IS NULL;
CREATE UNIQUE INDEX "Invoice_one_rectification" ON "Invoice" ("organizationId", "rectifiesId") WHERE "rectifiesId" IS NOT NULL;
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_amount_check" CHECK ("amount" > 0);
ALTER TABLE "EmailDelivery" ADD CONSTRAINT "EmailDelivery_attempts_check" CHECK ("attempts" >= 0);

-- Una factura emitida no se edita ni se borra, ni sus líneas. motorops.allow_purge solo lo activan los tests al limpiar.
CREATE FUNCTION invoice_issued_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  issued boolean;
BEGIN
  IF current_setting('motorops.allow_purge', true) = 'on' THEN
    RETURN COALESCE(NEW, OLD);
  END IF;
  IF TG_TABLE_NAME = 'Invoice' THEN
    issued := OLD."status" = 'ISSUED';
  ELSE
    -- Líneas de presupuesto (invoiceId nulo): no aplica. En UPDATE se comprueban la factura de antes y la de después.
    SELECT bool_or(i."status" = 'ISSUED') INTO issued FROM "Invoice" i
      WHERE i."id" IN (
        CASE WHEN TG_OP <> 'DELETE' THEN NEW."invoiceId" END,
        CASE WHEN TG_OP <> 'INSERT' THEN OLD."invoiceId" END);
  END IF;
  IF issued THEN
    RAISE EXCEPTION 'Issued invoices are immutable' USING ERRCODE = 'P0001';
  END IF;
  RETURN COALESCE(NEW, OLD);
END $$;
CREATE TRIGGER "Invoice_issued_immutable" BEFORE UPDATE OR DELETE ON "Invoice"
  FOR EACH ROW EXECUTE FUNCTION invoice_issued_immutable();
CREATE TRIGGER "DocumentLine_issued_immutable" BEFORE INSERT OR UPDATE OR DELETE ON "DocumentLine"
  FOR EACH ROW EXECUTE FUNCTION invoice_issued_immutable();
