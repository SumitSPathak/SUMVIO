ALTER TYPE "AccountStatus" ADD VALUE 'PENDING' BEFORE 'ACTIVE';
ALTER TABLE "Account"
  ADD COLUMN "nominee" VARCHAR(80),
  ADD COLUMN "verificationId" UUID,
  ADD COLUMN "invitationId" UUID;
CREATE UNIQUE INDEX "Account_verificationId_key" ON "Account"("verificationId");
CREATE UNIQUE INDEX "Account_invitationId_key" ON "Account"("invitationId");
