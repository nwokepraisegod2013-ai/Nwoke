-- Additive PostgreSQL migration for Nwoke's audited gaps.
-- Review against the live Neon schema before applying.
CREATE TYPE "BusinessTaskPriority" AS ENUM ('LOW', 'MEDIUM', 'HIGH', 'URGENT');
CREATE TYPE "FinanceRecurringFrequency" AS ENUM ('DAILY', 'WEEKLY', 'MONTHLY', 'QUARTERLY', 'YEARLY');

ALTER TABLE "BusinessProject"
  ADD COLUMN "description" TEXT,
  ADD COLUMN "objective" TEXT,
  ADD COLUMN "startDate" TIMESTAMP(3),
  ADD COLUMN "endDate" TIMESTAMP(3),
  ADD COLUMN "budget" DECIMAL(18,2),
  ADD COLUMN "ownerUserId" TEXT,
  ADD COLUMN "archivedAt" TIMESTAMP(3);

ALTER TABLE "BusinessTask"
  ADD COLUMN "description" TEXT,
  ADD COLUMN "priority" "BusinessTaskPriority" NOT NULL DEFAULT 'MEDIUM',
  ADD COLUMN "assigneeId" TEXT,
  ADD COLUMN "completedAt" TIMESTAMP(3),
  ADD COLUMN "archivedAt" TIMESTAMP(3);

CREATE INDEX "BusinessProject_workspaceId_archivedAt_idx"
  ON "BusinessProject"("workspaceId", "archivedAt");
CREATE INDEX "BusinessTask_projectId_priority_idx"
  ON "BusinessTask"("projectId", "priority");
CREATE INDEX "BusinessTask_assigneeId_status_idx"
  ON "BusinessTask"("assigneeId", "status");

CREATE TABLE "NoteTag" (
  "id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "color" TEXT NOT NULL DEFAULT '#64748b',
  "ownerId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "NoteTag_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "NoteTag_ownerId_name_key" ON "NoteTag"("ownerId", "name");
CREATE INDEX "NoteTag_ownerId_createdAt_idx" ON "NoteTag"("ownerId", "createdAt");
ALTER TABLE "NoteTag" ADD CONSTRAINT "NoteTag_ownerId_fkey"
  FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "NoteTagLink" (
  "noteId" TEXT NOT NULL,
  "tagId" TEXT NOT NULL,
  CONSTRAINT "NoteTagLink_pkey" PRIMARY KEY ("noteId", "tagId")
);
CREATE INDEX "NoteTagLink_tagId_idx" ON "NoteTagLink"("tagId");
ALTER TABLE "NoteTagLink" ADD CONSTRAINT "NoteTagLink_noteId_fkey"
  FOREIGN KEY ("noteId") REFERENCES "Note"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "NoteTagLink" ADD CONSTRAINT "NoteTagLink_tagId_fkey"
  FOREIGN KEY ("tagId") REFERENCES "NoteTag"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "NoteAttachment" (
  "id" TEXT NOT NULL,
  "noteId" TEXT NOT NULL,
  "ownerId" TEXT NOT NULL,
  "fileName" TEXT NOT NULL,
  "mimeType" TEXT NOT NULL,
  "byteSize" INTEGER NOT NULL,
  "storageKey" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "NoteAttachment_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "NoteAttachment_storageKey_key" ON "NoteAttachment"("storageKey");
CREATE INDEX "NoteAttachment_noteId_createdAt_idx" ON "NoteAttachment"("noteId", "createdAt");
CREATE INDEX "NoteAttachment_ownerId_createdAt_idx" ON "NoteAttachment"("ownerId", "createdAt");
ALTER TABLE "NoteAttachment" ADD CONSTRAINT "NoteAttachment_noteId_fkey"
  FOREIGN KEY ("noteId") REFERENCES "Note"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "NoteAttachment" ADD CONSTRAINT "NoteAttachment_ownerId_fkey"
  FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "FinanceAuditLog" (
  "id" TEXT NOT NULL,
  "ownerId" TEXT NOT NULL,
  "workspaceId" TEXT,
  "action" TEXT NOT NULL,
  "entityType" TEXT NOT NULL,
  "entityId" TEXT NOT NULL,
  "before" JSONB,
  "after" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "FinanceAuditLog_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "FinanceAuditLog_ownerId_createdAt_idx" ON "FinanceAuditLog"("ownerId", "createdAt");
CREATE INDEX "FinanceAuditLog_workspaceId_createdAt_idx" ON "FinanceAuditLog"("workspaceId", "createdAt");
CREATE INDEX "FinanceAuditLog_entityType_entityId_createdAt_idx"
  ON "FinanceAuditLog"("entityType", "entityId", "createdAt");
ALTER TABLE "FinanceAuditLog" ADD CONSTRAINT "FinanceAuditLog_ownerId_fkey"
  FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "FinanceRecurringRule" (
  "id" TEXT NOT NULL,
  "ownerId" TEXT NOT NULL,
  "workspaceId" TEXT,
  "frequency" "FinanceRecurringFrequency" NOT NULL,
  "interval" INTEGER NOT NULL DEFAULT 1,
  "amount" DECIMAL(18,2) NOT NULL,
  "currency" TEXT NOT NULL DEFAULT 'NGN',
  "type" "FinanceTransactionType" NOT NULL,
  "description" TEXT NOT NULL,
  "categoryId" TEXT,
  "accountId" TEXT,
  "startsAt" TIMESTAMP(3) NOT NULL,
  "endsAt" TIMESTAMP(3),
  "nextRunAt" TIMESTAMP(3) NOT NULL,
  "lastRunAt" TIMESTAMP(3),
  "isActive" BOOLEAN NOT NULL DEFAULT TRUE,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "FinanceRecurringRule_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "FinanceRecurringRule_ownerId_isActive_nextRunAt_idx"
  ON "FinanceRecurringRule"("ownerId", "isActive", "nextRunAt");
CREATE INDEX "FinanceRecurringRule_workspaceId_isActive_nextRunAt_idx"
  ON "FinanceRecurringRule"("workspaceId", "isActive", "nextRunAt");
ALTER TABLE "FinanceRecurringRule" ADD CONSTRAINT "FinanceRecurringRule_ownerId_fkey"
  FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "FinanceRecurringRule" ADD CONSTRAINT "FinanceRecurringRule_workspaceId_fkey"
  FOREIGN KEY ("workspaceId") REFERENCES "BusinessWorkspace"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "FinanceRecurringRule" ADD CONSTRAINT "FinanceRecurringRule_categoryId_fkey"
  FOREIGN KEY ("categoryId") REFERENCES "FinanceCategory"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "FinanceRecurringRule" ADD CONSTRAINT "FinanceRecurringRule_accountId_fkey"
  FOREIGN KEY ("accountId") REFERENCES "FinanceAccount"("id") ON DELETE SET NULL ON UPDATE CASCADE;
