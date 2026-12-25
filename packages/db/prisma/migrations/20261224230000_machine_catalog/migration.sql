-- CreateEnum
CREATE TYPE "CatalogType" AS ENUM ('MANUAL_PALLET_TRUCK', 'ELECTRIC_PALLET_TRUCK', 'STACKER', 'COUNTERBALANCE_3W', 'COUNTERBALANCE_4W', 'REACH_TRUCK', 'ORDER_PICKER', 'ROUGH_TERRAIN', 'OTHER');

-- CreateEnum
CREATE TYPE "CatalogEnvironment" AS ENUM ('INDOOR', 'OUTDOOR', 'BOTH');

-- CreateEnum
CREATE TYPE "CatalogNoteKind" AS ENUM ('RECOMMEND', 'AVOID');

-- CreateTable
CREATE TABLE "CatalogModel" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "brand" TEXT NOT NULL,
    "series" TEXT,
    "model" TEXT NOT NULL,
    "type" "CatalogType" NOT NULL,
    "power" "PowerSource",
    "environment" "CatalogEnvironment",
    "capacityKg" INTEGER NOT NULL,
    "loadCenterMm" INTEGER,
    "maxLiftMm" INTEGER,
    "loweredMastMm" INTEGER,
    "widthMm" INTEGER,
    "turningRadiusMm" INTEGER,
    "aisleMm" INTEGER,
    "weightKg" INTEGER,
    "residualLoads" TEXT,
    "specs" TEXT,
    "sourceName" TEXT NOT NULL,
    "sourceUrl" TEXT,
    "checkedOn" DATE NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CatalogModel_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CatalogNote" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "modelId" UUID NOT NULL,
    "kind" "CatalogNoteKind" NOT NULL DEFAULT 'RECOMMEND',
    "text" TEXT NOT NULL,
    "wholeSeries" BOOLEAN NOT NULL DEFAULT false,
    "authorUserId" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CatalogNote_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "CatalogModel_organizationId_id_key" ON "CatalogModel"("organizationId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "CatalogModel_organizationId_brand_model_key" ON "CatalogModel"("organizationId", "brand", "model");

-- CreateIndex
CREATE INDEX "CatalogNote_organizationId_modelId_idx" ON "CatalogNote"("organizationId", "modelId");

-- CreateIndex
CREATE UNIQUE INDEX "CatalogNote_organizationId_id_key" ON "CatalogNote"("organizationId", "id");

-- AddForeignKey
ALTER TABLE "CatalogModel" ADD CONSTRAINT "CatalogModel_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CatalogNote" ADD CONSTRAINT "CatalogNote_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CatalogNote" ADD CONSTRAINT "CatalogNote_organizationId_modelId_fkey" FOREIGN KEY ("organizationId", "modelId") REFERENCES "CatalogModel"("organizationId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CatalogNote" ADD CONSTRAINT "CatalogNote_authorUserId_fkey" FOREIGN KEY ("authorUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

