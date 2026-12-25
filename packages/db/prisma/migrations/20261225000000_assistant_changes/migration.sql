-- CreateTable
CREATE TABLE "AssistantChange" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "recordType" TEXT NOT NULL,
    "recordId" UUID,
    "label" TEXT,
    "input" JSONB NOT NULL,
    "before" JSONB,
    "rows" JSONB NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "decidedAt" TIMESTAMP(3),

    CONSTRAINT "AssistantChange_pkey" PRIMARY KEY ("id"),
    -- Prisma no expresa CHECK.
    CONSTRAINT "AssistantChange_status_check" CHECK ("status" IN ('PENDING', 'SAVED', 'DISCARDED'))
);

-- CreateIndex
CREATE INDEX "AssistantChange_organizationId_userId_status_createdAt_idx" ON "AssistantChange"("organizationId", "userId", "status", "createdAt");

-- AddForeignKey
ALTER TABLE "AssistantChange" ADD CONSTRAINT "AssistantChange_organizationId_userId_fkey" FOREIGN KEY ("organizationId", "userId") REFERENCES "Membership"("organizationId", "userId") ON DELETE CASCADE ON UPDATE CASCADE;
