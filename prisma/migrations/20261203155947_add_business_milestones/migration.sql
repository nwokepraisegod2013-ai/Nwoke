-- CreateEnum
CREATE TYPE "BusinessMilestoneStatus" AS ENUM ('PLANNED', 'IN_PROGRESS', 'COMPLETED', 'BLOCKED');

-- CreateTable
CREATE TABLE "BusinessMilestone" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "status" "BusinessMilestoneStatus" NOT NULL DEFAULT 'PLANNED',
    "dueDate" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "projectId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BusinessMilestone_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "BusinessMilestone_projectId_status_idx" ON "BusinessMilestone"("projectId", "status");

-- CreateIndex
CREATE INDEX "BusinessMilestone_projectId_dueDate_idx" ON "BusinessMilestone"("projectId", "dueDate");

-- AddForeignKey
ALTER TABLE "BusinessMilestone" ADD CONSTRAINT "BusinessMilestone_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "BusinessProject"("id") ON DELETE CASCADE ON UPDATE CASCADE;
