-- Acceso a un segundo taller, a la espera de que la persona lo confirme desde su correo. Los que ya existen no cambian.
ALTER TABLE "Membership" ADD COLUMN "pending" BOOLEAN NOT NULL DEFAULT false;
-- Un acceso pendiente nunca está activo.
ALTER TABLE "Membership" ADD CONSTRAINT "Membership_pending_inactive" CHECK (NOT ("pending" AND "active"));

ALTER TABLE "PasswordReset" ADD COLUMN "membershipId" UUID;
ALTER TABLE "PasswordReset" ADD CONSTRAINT "PasswordReset_membershipId_fkey" FOREIGN KEY ("membershipId") REFERENCES "Membership"("id") ON DELETE CASCADE ON UPDATE CASCADE;
CREATE INDEX "PasswordReset_membershipId_idx" ON "PasswordReset"("membershipId");
