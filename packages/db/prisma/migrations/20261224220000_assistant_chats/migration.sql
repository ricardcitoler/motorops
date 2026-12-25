-- CreateTable
CREATE TABLE "Chat" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "ownerUserId" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "shared" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastMessageAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Chat_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ChatMessage" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "chatId" UUID NOT NULL,
    "role" TEXT NOT NULL,
    "parts" JSONB NOT NULL,
    "needs" TEXT[],
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ChatMessage_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Chat_organizationId_ownerUserId_lastMessageAt_idx" ON "Chat"("organizationId", "ownerUserId", "lastMessageAt");

-- CreateIndex
CREATE UNIQUE INDEX "Chat_organizationId_id_key" ON "Chat"("organizationId", "id");

-- CreateIndex
CREATE INDEX "ChatMessage_organizationId_chatId_createdAt_idx" ON "ChatMessage"("organizationId", "chatId", "createdAt");

-- AddForeignKey
ALTER TABLE "Chat" ADD CONSTRAINT "Chat_organizationId_ownerUserId_fkey" FOREIGN KEY ("organizationId", "ownerUserId") REFERENCES "Membership"("organizationId", "userId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChatMessage" ADD CONSTRAINT "ChatMessage_organizationId_chatId_fkey" FOREIGN KEY ("organizationId", "chatId") REFERENCES "Chat"("organizationId", "id") ON DELETE CASCADE ON UPDATE CASCADE;



-- SQL a mano (Prisma no lo expresa)

ALTER TABLE "ChatMessage" ADD CONSTRAINT "ChatMessage_role_check" CHECK ("role" IN ('user', 'assistant'));
