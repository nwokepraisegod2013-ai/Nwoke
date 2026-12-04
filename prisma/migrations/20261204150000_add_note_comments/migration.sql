-- Add authenticated, threaded comments to notes.
-- Existing notes and users are preserved.

ALTER TYPE "ActivityType" ADD VALUE 'NOTE_COMMENTED';

CREATE TABLE "NoteComment" (
    "id" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "editedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "noteId" TEXT NOT NULL,
    "authorId" TEXT NOT NULL,
    "parentId" TEXT,

    CONSTRAINT "NoteComment_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "NoteComment_noteId_createdAt_idx"
ON "NoteComment"("noteId", "createdAt");

CREATE INDEX "NoteComment_authorId_createdAt_idx"
ON "NoteComment"("authorId", "createdAt");

CREATE INDEX "NoteComment_parentId_idx"
ON "NoteComment"("parentId");

ALTER TABLE "NoteComment"
ADD CONSTRAINT "NoteComment_noteId_fkey"
FOREIGN KEY ("noteId") REFERENCES "Note"("id")
ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "NoteComment"
ADD CONSTRAINT "NoteComment_authorId_fkey"
FOREIGN KEY ("authorId") REFERENCES "User"("id")
ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "NoteComment"
ADD CONSTRAINT "NoteComment_parentId_fkey"
FOREIGN KEY ("parentId") REFERENCES "NoteComment"("id")
ON DELETE SET NULL ON UPDATE CASCADE;