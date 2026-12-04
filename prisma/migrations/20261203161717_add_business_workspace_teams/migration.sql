-- CreateEnum
CREATE TYPE "BusinessWorkspaceRole" AS ENUM ('ADMIN', 'MANAGER', 'MEMBER');

-- CreateTable
CREATE TABLE "BusinessWorkspaceMember" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "role" "BusinessWorkspaceRole" NOT NULL DEFAULT 'MEMBER',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BusinessWorkspaceMember_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BusinessWorkspaceInvitation" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "role" "BusinessWorkspaceRole" NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "invitedById" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "acceptedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BusinessWorkspaceInvitation_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "BusinessWorkspaceMember_userId_role_idx" ON "BusinessWorkspaceMember"("userId", "role");

-- CreateIndex
CREATE INDEX "BusinessWorkspaceMember_workspaceId_role_idx" ON "BusinessWorkspaceMember"("workspaceId", "role");

-- CreateIndex
CREATE UNIQUE INDEX "BusinessWorkspaceMember_workspaceId_userId_key" ON "BusinessWorkspaceMember"("workspaceId", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "BusinessWorkspaceInvitation_tokenHash_key" ON "BusinessWorkspaceInvitation"("tokenHash");

-- CreateIndex
CREATE INDEX "BusinessWorkspaceInvitation_workspaceId_email_idx" ON "BusinessWorkspaceInvitation"("workspaceId", "email");

-- CreateIndex
CREATE INDEX "BusinessWorkspaceInvitation_email_expiresAt_idx" ON "BusinessWorkspaceInvitation"("email", "expiresAt");

-- CreateIndex
CREATE INDEX "BusinessWorkspaceInvitation_workspaceId_acceptedAt_idx" ON "BusinessWorkspaceInvitation"("workspaceId", "acceptedAt");

-- AddForeignKey
ALTER TABLE "BusinessWorkspaceMember" ADD CONSTRAINT "BusinessWorkspaceMember_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "BusinessWorkspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BusinessWorkspaceMember" ADD CONSTRAINT "BusinessWorkspaceMember_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BusinessWorkspaceInvitation" ADD CONSTRAINT "BusinessWorkspaceInvitation_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "BusinessWorkspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BusinessWorkspaceInvitation" ADD CONSTRAINT "BusinessWorkspaceInvitation_invitedById_fkey" FOREIGN KEY ("invitedById") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
