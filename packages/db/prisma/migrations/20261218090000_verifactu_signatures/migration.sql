
-- CreateEnum
CREATE TYPE "SignatureKind" AS ENUM ('RECEPTION', 'DELIVERY');

-- CreateTable
CREATE TABLE "BillingRecord" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "invoiceId" UUID NOT NULL,
    "sequence" INTEGER NOT NULL,
    "issuerTaxId" TEXT NOT NULL,
    "invoiceNumber" TEXT NOT NULL,
    "issueDate" TEXT NOT NULL,
    "invoiceType" TEXT NOT NULL,
    "taxTotal" TEXT NOT NULL,
    "total" TEXT NOT NULL,
    "previousHash" TEXT,
    "hash" TEXT NOT NULL,
    "generatedAt" TEXT NOT NULL,
    "qrUrl" TEXT NOT NULL,
    "submittedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BillingRecord_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WorkOrderSignature" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "workOrderId" UUID NOT NULL,
    "kind" "SignatureKind" NOT NULL,
    "signerName" TEXT NOT NULL,
    "signerTaxId" TEXT,
    "odometer" INTEGER,
    "damages" TEXT,
    "terms" TEXT NOT NULL,
    "image" BYTEA NOT NULL,
    "signedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdByUserId" UUID NOT NULL,

    CONSTRAINT "WorkOrderSignature_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "BillingRecord_organizationId_invoiceId_key" ON "BillingRecord"("organizationId", "invoiceId");

-- CreateIndex
CREATE UNIQUE INDEX "BillingRecord_organizationId_sequence_key" ON "BillingRecord"("organizationId", "sequence");

-- CreateIndex
CREATE UNIQUE INDEX "WorkOrderSignature_organizationId_workOrderId_kind_key" ON "WorkOrderSignature"("organizationId", "workOrderId", "kind");

-- AddForeignKey
ALTER TABLE "BillingRecord" ADD CONSTRAINT "BillingRecord_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BillingRecord" ADD CONSTRAINT "BillingRecord_organizationId_invoiceId_fkey" FOREIGN KEY ("organizationId", "invoiceId") REFERENCES "Invoice"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkOrderSignature" ADD CONSTRAINT "WorkOrderSignature_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkOrderSignature" ADD CONSTRAINT "WorkOrderSignature_organizationId_workOrderId_fkey" FOREIGN KEY ("organizationId", "workOrderId") REFERENCES "WorkOrder"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkOrderSignature" ADD CONSTRAINT "WorkOrderSignature_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- A mano: la cadena no admite dos registros que sigan al mismo anterior, ni dos "primeros".
CREATE UNIQUE INDEX "BillingRecord_chain_key" ON "BillingRecord" ("organizationId", COALESCE("previousHash", ''));
ALTER TABLE "BillingRecord" ADD CONSTRAINT "BillingRecord_hash_check" CHECK ("hash" ~ '^[0-9A-F]{64}$');
ALTER TABLE "BillingRecord" ADD CONSTRAINT "BillingRecord_sequence_check" CHECK ("sequence" > 0 AND (("sequence" = 1) = ("previousHash" IS NULL)));
ALTER TABLE "WorkOrderSignature" ADD CONSTRAINT "WorkOrderSignature_image_check" CHECK (octet_length("image") BETWEEN 100 AND 300000);
ALTER TABLE "WorkOrderSignature" ADD CONSTRAINT "WorkOrderSignature_odometer_check" CHECK ("odometer" IS NULL OR "odometer" >= 0);

-- Registros de facturación y firmas no se editan ni se borran (salvo la limpieza de los tests).
CREATE FUNCTION immutable_row() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF current_setting('motorops.allow_purge', true) = 'on' THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION '% rows are immutable', TG_TABLE_NAME USING ERRCODE = 'P0001';
END $$;
CREATE TRIGGER "BillingRecord_immutable" BEFORE UPDATE OR DELETE ON "BillingRecord"
  FOR EACH ROW EXECUTE FUNCTION immutable_row();
CREATE TRIGGER "WorkOrderSignature_immutable" BEFORE UPDATE OR DELETE ON "WorkOrderSignature"
  FOR EACH ROW EXECUTE FUNCTION immutable_row();
