-- Add workspace ownership to business finance accounts and categories.
-- Existing personal records retain NULL workspaceId.

ALTER TABLE "FinanceAccount"
ADD COLUMN "workspaceId" TEXT;

ALTER TABLE "FinanceCategory"
ADD COLUMN "workspaceId" TEXT;

-- Prevent business financial records from becoming personal records
-- when a workspace is deleted.
ALTER TABLE "FinanceTransaction"
DROP CONSTRAINT "FinanceTransaction_workspaceId_fkey";

ALTER TABLE "FinanceTransaction"
ADD CONSTRAINT "FinanceTransaction_workspaceId_fkey"
FOREIGN KEY ("workspaceId") REFERENCES "BusinessWorkspace"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "FinanceBudget"
DROP CONSTRAINT "FinanceBudget_workspaceId_fkey";

ALTER TABLE "FinanceBudget"
ADD CONSTRAINT "FinanceBudget_workspaceId_fkey"
FOREIGN KEY ("workspaceId") REFERENCES "BusinessWorkspace"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "FinanceAccount"
ADD CONSTRAINT "FinanceAccount_workspaceId_fkey"
FOREIGN KEY ("workspaceId") REFERENCES "BusinessWorkspace"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "FinanceCategory"
ADD CONSTRAINT "FinanceCategory_workspaceId_fkey"
FOREIGN KEY ("workspaceId") REFERENCES "BusinessWorkspace"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;

-- Keep personal and business category uniqueness separate.
DROP INDEX "FinanceCategory_ownerId_name_type_key";

CREATE UNIQUE INDEX "FinanceCategory_personal_owner_name_type_key"
ON "FinanceCategory" ("ownerId", LOWER(BTRIM("name")), "type")
WHERE "workspaceId" IS NULL;

CREATE UNIQUE INDEX "FinanceCategory_workspace_owner_name_type_key"
ON "FinanceCategory" ("ownerId", "workspaceId", LOWER(BTRIM("name")), "type")
WHERE "workspaceId" IS NOT NULL;

CREATE INDEX "FinanceAccount_workspaceId_isArchived_idx"
ON "FinanceAccount" ("workspaceId", "isArchived");

CREATE INDEX "FinanceCategory_workspaceId_type_idx"
ON "FinanceCategory" ("workspaceId", "type");