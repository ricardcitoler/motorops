-- CreateTable
CREATE TABLE "Dashboard" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "ownerUserId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "shared" BOOLEAN NOT NULL DEFAULT false,
    "isHome" BOOLEAN NOT NULL DEFAULT false,
    "widgets" JSONB NOT NULL DEFAULT '[]',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Dashboard_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Dashboard_organizationId_ownerUserId_idx" ON "Dashboard"("organizationId", "ownerUserId");

-- CreateIndex
CREATE UNIQUE INDEX "Dashboard_organizationId_id_key" ON "Dashboard"("organizationId", "id");

-- AddForeignKey
ALTER TABLE "Dashboard" ADD CONSTRAINT "Dashboard_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Dashboard" ADD CONSTRAINT "Dashboard_ownerUserId_fkey" FOREIGN KEY ("ownerUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- SQL a mano (Prisma no lo expresa)

-- Cada usuario tiene como mucho un panel de inicio en cada taller.
CREATE UNIQUE INDEX "Dashboard_one_home_per_user" ON "Dashboard"("organizationId", "ownerUserId") WHERE "isHome";
