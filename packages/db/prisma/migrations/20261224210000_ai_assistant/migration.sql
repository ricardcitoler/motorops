-- CreateTable
CREATE TABLE "AiSettings" (
    "organizationId" UUID NOT NULL,
    "provider" TEXT,
    "model" TEXT,
    "encryptedKey" TEXT,
    "mcpEnabled" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AiSettings_pkey" PRIMARY KEY ("organizationId")
);

-- CreateTable
CREATE TABLE "McpKey" (
    "id" TEXT NOT NULL,
    "organizationId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "hash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "lastUsedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "McpKey_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "McpKey_organizationId_userId_idx" ON "McpKey"("organizationId", "userId");

-- AddForeignKey
ALTER TABLE "AiSettings" ADD CONSTRAINT "AiSettings_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "McpKey" ADD CONSTRAINT "McpKey_organizationId_userId_fkey" FOREIGN KEY ("organizationId", "userId") REFERENCES "Membership"("organizationId", "userId") ON DELETE CASCADE ON UPDATE CASCADE;


-- SQL a mano (Prisma no lo expresa)

-- Con proveedor hay modelo y, si es un servicio externo, clave. Apagado no queda ninguna clave guardada.
ALTER TABLE "AiSettings" ADD CONSTRAINT "AiSettings_complete" CHECK (
  CASE
    WHEN "provider" IS NULL THEN "model" IS NULL AND "encryptedKey" IS NULL
    WHEN "provider" = 'local' THEN "model" IS NOT NULL AND "encryptedKey" IS NULL
    WHEN "provider" IN ('anthropic', 'openai', 'google', 'mistral') THEN "model" IS NOT NULL AND "encryptedKey" IS NOT NULL
    ELSE false
  END
);
