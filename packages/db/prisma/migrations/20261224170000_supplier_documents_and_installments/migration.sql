-- CreateEnum
CREATE TYPE "SupplierInvoiceStatus" AS ENUM ('DRAFT', 'POSTED');

-- DropIndex
DROP INDEX "PurchaseOrderLine_organizationId_purchaseOrderId_productId_key";

-- AlterTable
ALTER TABLE "FleetContract" ADD COLUMN     "billingFrom" DATE;

-- AlterTable
ALTER TABLE "Invoice" ADD COLUMN     "fleetContractId" UUID,
ADD COLUMN     "periodEnd" DATE,
ADD COLUMN     "periodStart" DATE;

-- AlterTable
ALTER TABLE "Organization" ADD COLUMN     "deliveryNoteSeq" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "PurchaseOrderLine" ADD COLUMN     "workOrderId" UUID;

-- AlterTable
ALTER TABLE "StockMovement" ADD COLUMN     "deliveryNoteId" UUID;

-- AlterTable
ALTER TABLE "Supplier" ADD COLUMN     "paymentTermsDays" INTEGER;

-- CreateTable
CREATE TABLE "DeliveryNote" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "number" INTEGER NOT NULL,
    "supplierId" UUID NOT NULL,
    "reference" TEXT,
    "receivedOn" DATE NOT NULL,
    "notes" TEXT,
    "createdById" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DeliveryNote_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SupplierInvoice" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "supplierId" UUID NOT NULL,
    "number" TEXT NOT NULL,
    "status" "SupplierInvoiceStatus" NOT NULL DEFAULT 'DRAFT',
    "issueDate" DATE NOT NULL,
    "dueDate" DATE NOT NULL,
    "notes" TEXT,
    "subtotal" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "taxTotal" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "total" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "paid" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "createdById" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SupplierInvoice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SupplierInvoiceLine" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "supplierInvoiceId" UUID NOT NULL,
    "deliveryNoteId" UUID,
    "concept" TEXT NOT NULL,
    "base" DECIMAL(12,2) NOT NULL,
    "taxRate" DECIMAL(5,2) NOT NULL,
    "tax" DECIMAL(12,2) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SupplierInvoiceLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SupplierPayment" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "supplierInvoiceId" UUID NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "method" "PaymentMethod" NOT NULL,
    "paidAt" TIMESTAMP(3) NOT NULL,
    "note" TEXT,
    "idempotencyKey" TEXT NOT NULL,
    "createdById" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SupplierPayment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "DeliveryNote_organizationId_id_key" ON "DeliveryNote"("organizationId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "DeliveryNote_organizationId_number_key" ON "DeliveryNote"("organizationId", "number");

-- CreateIndex
CREATE UNIQUE INDEX "DeliveryNote_organizationId_supplierId_reference_key" ON "DeliveryNote"("organizationId", "supplierId", "reference");

-- CreateIndex
CREATE INDEX "SupplierInvoice_organizationId_status_dueDate_idx" ON "SupplierInvoice"("organizationId", "status", "dueDate");

-- CreateIndex
CREATE UNIQUE INDEX "SupplierInvoice_organizationId_id_key" ON "SupplierInvoice"("organizationId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "SupplierInvoice_organizationId_supplierId_number_key" ON "SupplierInvoice"("organizationId", "supplierId", "number");

-- CreateIndex
CREATE INDEX "SupplierInvoiceLine_organizationId_supplierInvoiceId_idx" ON "SupplierInvoiceLine"("organizationId", "supplierInvoiceId");

-- CreateIndex
CREATE UNIQUE INDEX "SupplierInvoiceLine_organizationId_deliveryNoteId_key" ON "SupplierInvoiceLine"("organizationId", "deliveryNoteId");

-- CreateIndex
CREATE INDEX "SupplierPayment_organizationId_supplierInvoiceId_idx" ON "SupplierPayment"("organizationId", "supplierInvoiceId");

-- CreateIndex
CREATE UNIQUE INDEX "SupplierPayment_organizationId_idempotencyKey_key" ON "SupplierPayment"("organizationId", "idempotencyKey");

-- CreateIndex
CREATE INDEX "Invoice_organizationId_fleetContractId_idx" ON "Invoice"("organizationId", "fleetContractId");

-- CreateIndex
CREATE INDEX "PurchaseOrderLine_organizationId_workOrderId_idx" ON "PurchaseOrderLine"("organizationId", "workOrderId");

-- CreateIndex
CREATE UNIQUE INDEX "PurchaseOrderLine_order_product_workOrder_key" ON "PurchaseOrderLine"("organizationId", "purchaseOrderId", "productId", "workOrderId") NULLS NOT DISTINCT;

-- CreateIndex
CREATE INDEX "StockMovement_organizationId_deliveryNoteId_idx" ON "StockMovement"("organizationId", "deliveryNoteId");

-- AddForeignKey
ALTER TABLE "StockMovement" ADD CONSTRAINT "StockMovement_organizationId_deliveryNoteId_fkey" FOREIGN KEY ("organizationId", "deliveryNoteId") REFERENCES "DeliveryNote"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_organizationId_fleetContractId_fkey" FOREIGN KEY ("organizationId", "fleetContractId") REFERENCES "FleetContract"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseOrderLine" ADD CONSTRAINT "PurchaseOrderLine_organizationId_workOrderId_fkey" FOREIGN KEY ("organizationId", "workOrderId") REFERENCES "WorkOrder"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DeliveryNote" ADD CONSTRAINT "DeliveryNote_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DeliveryNote" ADD CONSTRAINT "DeliveryNote_organizationId_supplierId_fkey" FOREIGN KEY ("organizationId", "supplierId") REFERENCES "Supplier"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DeliveryNote" ADD CONSTRAINT "DeliveryNote_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupplierInvoice" ADD CONSTRAINT "SupplierInvoice_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupplierInvoice" ADD CONSTRAINT "SupplierInvoice_organizationId_supplierId_fkey" FOREIGN KEY ("organizationId", "supplierId") REFERENCES "Supplier"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupplierInvoice" ADD CONSTRAINT "SupplierInvoice_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupplierInvoiceLine" ADD CONSTRAINT "SupplierInvoiceLine_organizationId_supplierInvoiceId_fkey" FOREIGN KEY ("organizationId", "supplierInvoiceId") REFERENCES "SupplierInvoice"("organizationId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupplierInvoiceLine" ADD CONSTRAINT "SupplierInvoiceLine_organizationId_deliveryNoteId_fkey" FOREIGN KEY ("organizationId", "deliveryNoteId") REFERENCES "DeliveryNote"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupplierPayment" ADD CONSTRAINT "SupplierPayment_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupplierPayment" ADD CONSTRAINT "SupplierPayment_organizationId_supplierInvoiceId_fkey" FOREIGN KEY ("organizationId", "supplierInvoiceId") REFERENCES "SupplierInvoice"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupplierPayment" ADD CONSTRAINT "SupplierPayment_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- SQL a mano: lo que Prisma no expresa.
-- (Arriba, NULLS NOT DISTINCT: sin OT, un recambio también aparece una sola vez por pedido.)

-- Una factura ordinaria por cuota de contrato (periodo identificado por su primer día).
CREATE UNIQUE INDEX "Invoice_one_per_installment" ON "Invoice" ("organizationId", "fleetContractId", "periodStart") WHERE "rectifiesId" IS NULL AND "fleetContractId" IS NOT NULL;
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_installment_check"
  CHECK (num_nonnulls("fleetContractId", "periodStart", "periodEnd") IN (0, 3) AND "periodEnd" >= "periodStart" AND ("fleetContractId" IS NULL OR "workOrderId" IS NULL));

ALTER TABLE "Supplier" ADD CONSTRAINT "Supplier_paymentTermsDays_check" CHECK ("paymentTermsDays" BETWEEN 0 AND 365);
ALTER TABLE "SupplierInvoice" ADD CONSTRAINT "SupplierInvoice_dates_check" CHECK ("dueDate" >= "issueDate");
-- Un pago no supera el total; un borrador no tiene pagos.
ALTER TABLE "SupplierInvoice" ADD CONSTRAINT "SupplierInvoice_paid_check" CHECK ("paid" = 0 OR ("status" = 'POSTED' AND "paid" > 0 AND "paid" <= "total"));
ALTER TABLE "SupplierInvoiceLine" ADD CONSTRAINT "SupplierInvoiceLine_taxRate_check" CHECK ("taxRate" BETWEEN 0 AND 100);
ALTER TABLE "SupplierPayment" ADD CONSTRAINT "SupplierPayment_amount_check" CHECK ("amount" > 0);

-- Los contratos que ya existían se venían facturando a mano: sus cuotas se proponen desde hoy.
UPDATE "FleetContract" SET "billingFrom" = CURRENT_DATE WHERE "status" IN ('ACTIVE', 'CLOSED');
