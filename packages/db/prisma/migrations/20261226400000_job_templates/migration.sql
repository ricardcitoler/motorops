-- AlterTable
ALTER TABLE "WorkTask" ADD COLUMN     "jobTemplateId" UUID;

-- CreateTable
CREATE TABLE "JobTemplate" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "JobTemplate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "JobTemplateTask" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "templateId" UUID NOT NULL,
    "description" TEXT NOT NULL,
    "estimatedMinutes" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "JobTemplateTask_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "JobTemplatePart" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "templateId" UUID NOT NULL,
    "productId" UUID NOT NULL,
    "quantity" DECIMAL(12,3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "JobTemplatePart_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "JobTemplate_organizationId_id_key" ON "JobTemplate"("organizationId", "id");

-- CreateIndex
CREATE INDEX "JobTemplateTask_organizationId_templateId_idx" ON "JobTemplateTask"("organizationId", "templateId");

-- CreateIndex
CREATE INDEX "JobTemplatePart_organizationId_productId_idx" ON "JobTemplatePart"("organizationId", "productId");

-- CreateIndex
CREATE UNIQUE INDEX "JobTemplatePart_organizationId_templateId_productId_key" ON "JobTemplatePart"("organizationId", "templateId", "productId");

-- AddForeignKey
ALTER TABLE "JobTemplate" ADD CONSTRAINT "JobTemplate_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JobTemplateTask" ADD CONSTRAINT "JobTemplateTask_organizationId_templateId_fkey" FOREIGN KEY ("organizationId", "templateId") REFERENCES "JobTemplate"("organizationId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JobTemplatePart" ADD CONSTRAINT "JobTemplatePart_organizationId_templateId_fkey" FOREIGN KEY ("organizationId", "templateId") REFERENCES "JobTemplate"("organizationId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JobTemplatePart" ADD CONSTRAINT "JobTemplatePart_organizationId_productId_fkey" FOREIGN KEY ("organizationId", "productId") REFERENCES "Product"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Prisma cannot express this: two jobs of a workshop cannot share a name, whatever the case.
CREATE UNIQUE INDEX "JobTemplate_organizationId_lower_name_key" ON "JobTemplate"("organizationId", lower("name"));
