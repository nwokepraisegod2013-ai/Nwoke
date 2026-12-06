-- CreateEnum
CREATE TYPE "BusinessTaskPriority" AS ENUM ('LOW', 'MEDIUM', 'HIGH', 'URGENT');

-- AlterTable
ALTER TABLE "BusinessTask" ADD COLUMN     "assigneeId" TEXT,
ADD COLUMN     "priority" "BusinessTaskPriority" NOT NULL DEFAULT 'MEDIUM';

-- CreateIndex
CREATE INDEX "BusinessTask_assigneeId_idx" ON "BusinessTask"("assigneeId");

-- CreateIndex
CREATE INDEX "BusinessTask_priority_idx" ON "BusinessTask"("priority");

-- AddForeignKey
ALTER TABLE "BusinessTask" ADD CONSTRAINT "BusinessTask_assigneeId_fkey" FOREIGN KEY ("assigneeId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
