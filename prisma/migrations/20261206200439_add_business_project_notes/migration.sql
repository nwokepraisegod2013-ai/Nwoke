-- CreateTable
CREATE TABLE "BusinessProjectNote" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "noteId" TEXT NOT NULL,
    "addedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BusinessProjectNote_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "BusinessProjectNote_projectId_createdAt_idx" ON "BusinessProjectNote"("projectId", "createdAt");

-- CreateIndex
CREATE INDEX "BusinessProjectNote_noteId_idx" ON "BusinessProjectNote"("noteId");

-- CreateIndex
CREATE INDEX "BusinessProjectNote_addedById_idx" ON "BusinessProjectNote"("addedById");

-- CreateIndex
CREATE UNIQUE INDEX "BusinessProjectNote_projectId_noteId_key" ON "BusinessProjectNote"("projectId", "noteId");

-- AddForeignKey
ALTER TABLE "BusinessProjectNote" ADD CONSTRAINT "BusinessProjectNote_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "BusinessProject"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BusinessProjectNote" ADD CONSTRAINT "BusinessProjectNote_noteId_fkey" FOREIGN KEY ("noteId") REFERENCES "Note"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BusinessProjectNote" ADD CONSTRAINT "BusinessProjectNote_addedById_fkey" FOREIGN KEY ("addedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
