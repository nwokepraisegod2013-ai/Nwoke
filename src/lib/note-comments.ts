import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/prisma";

export const createCommentInput = z.object({
  content: z.string().trim().min(1).max(5000),
  parentId: z.string().cuid().nullable().optional(),
}).strict();

export const updateCommentInput = z.object({
  content: z.string().trim().min(1).max(5000),
}).strict();

export const commentSelect = {
  id: true,
  content: true,
  editedAt: true,
  createdAt: true,
  parentId: true,
  author: {
    select: {
      id: true,
      name: true,
      imageUrl: true,
    },
  },
} as const;

export async function listNoteComments(noteId: string) {
  const comments = await prisma.noteComment.findMany({
    where: { noteId },
    orderBy: { createdAt: "desc" },
    take: 100,
    select: commentSelect,
  });

  return comments.reverse();
}

/**
 * Lock and revalidate the parent note before private comment mutations.
 * Note-first ordering serializes these operations with note deletion.
 */
async function lockPrivateNote(
  tx: Prisma.TransactionClient,
  noteId: string
): Promise<boolean> {
  const lockedNotes = await tx.$queryRaw<Array<{ id: string }>>`
    SELECT "id"
    FROM "Note"
    WHERE "id" = ${noteId}
      AND "isDeleted" = false
      AND NOT EXISTS (
        SELECT 1
        FROM "BusinessProjectNote"
        WHERE "BusinessProjectNote"."noteId" = "Note"."id"
      )
    FOR UPDATE
  `;

  return lockedNotes.length > 0;
}

export async function createNoteComment(
  noteId: string,
  authorId: string,
  input: z.infer<typeof createCommentInput>
) {
  return prisma.$transaction(async (tx) => {
    if (!(await lockPrivateNote(tx, noteId))) {
      return { status: "note_not_found" as const };
    }

    if (input.parentId) {
      const parent = await tx.noteComment.findFirst({
        where: {
          id: input.parentId,
          noteId,
          parentId: null,
        },
        select: { id: true },
      });

      if (!parent) return { status: "invalid_parent" as const };
    }

    const comment = await tx.noteComment.create({
      data: {
        noteId,
        authorId,
        content: input.content,
        ...(input.parentId ? { parentId: input.parentId } : {}),
      },
      select: commentSelect,
    });

    await tx.activity.create({
      data: {
        userId: authorId,
        type: "NOTE_COMMENTED",
        metadata: { noteId, commentId: comment.id },
      },
    });

    return { status: "created" as const, comment };
  });
}

export async function updateNoteComment(
  noteId: string,
  commentId: string,
  userId: string,
  isOwner: boolean,
  content: string
) {
  return prisma.$transaction(async (tx) => {
    if (!(await lockPrivateNote(tx, noteId))) {
      return { status: "note_not_found" as const };
    }

    const existing = await tx.noteComment.findFirst({
      where: { id: commentId, noteId },
      select: { id: true, authorId: true },
    });

    if (!existing) return { status: "not_found" as const };

    if (existing.authorId !== userId && !isOwner) {
      return { status: "forbidden" as const };
    }

    const comment = await tx.noteComment.update({
      where: { id: commentId },
      data: { content, editedAt: new Date() },
      select: commentSelect,
    });

    return { status: "updated" as const, comment };
  });
}

export async function deleteNoteComment(
  noteId: string,
  commentId: string,
  userId: string,
  isOwner: boolean
) {
  return prisma.$transaction(async (tx) => {
    if (!(await lockPrivateNote(tx, noteId))) {
      return { status: "note_not_found" as const };
    }

    const existing = await tx.noteComment.findFirst({
      where: { id: commentId, noteId },
      select: { id: true, authorId: true },
    });

    if (!existing) return { status: "not_found" as const };

    if (existing.authorId !== userId && !isOwner) {
      return { status: "forbidden" as const };
    }

    await tx.noteComment.delete({ where: { id: commentId } });
    return { status: "deleted" as const };
  });
}

/**
 * Shared-comment lock order:
 * 1. Discover the share's note without taking a lock.
 * 2. Lock the active note row.
 * 3. Lock the matching share row.
 * 4. Re-read and validate the share after acquiring both locks.
 *
 * Note deletion already updates the Note row before revoking NoteShare rows.
 * Share revocation updates only the NoteShare row. This ordering prevents
 * a comment operation from passing validation after revocation or deletion.
 */
async function findActiveShare(
  tx: Prisma.TransactionClient,
  token: string
) {
  if (!/^[a-f0-9]{64}$/.test(token)) return null;

  const candidate = await tx.noteShare.findUnique({
    where: { token },
    select: { noteId: true },
  });

  if (!candidate) return null;

  const lockedNotes = await tx.$queryRaw<
    Array<{ id: string; ownerId: string }>
  >`
    SELECT "id", "ownerId"
    FROM "Note"
    WHERE "id" = ${candidate.noteId}
      AND "isDeleted" = false
      AND NOT EXISTS (
        SELECT 1
        FROM "BusinessProjectNote"
        WHERE "BusinessProjectNote"."noteId" = "Note"."id"
      )
    FOR UPDATE
  `;

  const note = lockedNotes[0];

  if (!note) return null;

  await tx.$queryRaw<Array<{ id: string }>>`
    SELECT "id"
    FROM "NoteShare"
    WHERE "token" = ${token}
      AND "noteId" = ${note.id}
    FOR UPDATE
  `;

  // Re-read after acquiring the row locks. Under READ COMMITTED this
  // statement sees a revocation committed while the lock was being awaited.
  const now = new Date();

  const share = await tx.noteShare.findFirst({
    where: {
      token,
      noteId: note.id,
      revokedAt: null,
      OR: [
        { expiresAt: null },
        { expiresAt: { gt: now } },
      ],
    },
    select: {
      noteId: true,
    },
  });

  if (!share) return null;

  return {
    noteId: share.noteId,
    note: { ownerId: note.ownerId },
  };
}

export async function listSharedNoteComments(token: string) {
  return prisma.$transaction(async (tx) => {
    const share = await findActiveShare(tx, token);
    if (!share) return { status: "unavailable" as const };

    const comments = await tx.noteComment.findMany({
      where: { noteId: share.noteId },
      orderBy: { createdAt: "desc" },
      take: 100,
      select: commentSelect,
    });

    return { status: "ok" as const, comments: comments.reverse(), ownerId: share.note.ownerId };
  });
}

export async function createSharedNoteComment(
  token: string,
  authorId: string,
  input: z.infer<typeof createCommentInput>
) {
  return prisma.$transaction(async (tx) => {
    const share = await findActiveShare(tx, token);
    if (!share) return { status: "unavailable" as const };

    if (input.parentId) {
      const parent = await tx.noteComment.findFirst({
        where: {
          id: input.parentId,
          noteId: share.noteId,
          parentId: null,
        },
        select: { id: true },
      });

      if (!parent) return { status: "invalid_parent" as const };
    }

    const comment = await tx.noteComment.create({
      data: {
        noteId: share.noteId,
        authorId,
        content: input.content,
        ...(input.parentId ? { parentId: input.parentId } : {}),
      },
      select: commentSelect,
    });

    await tx.activity.create({
      data: {
        userId: authorId,
        type: "NOTE_COMMENTED",
        metadata: { noteId: share.noteId, commentId: comment.id },
      },
    });

    return { status: "created" as const, comment };
  });
}

export async function updateSharedNoteComment(
  token: string,
  commentId: string,
  userId: string,
  content: string
) {
  return prisma.$transaction(async (tx) => {
    const share = await findActiveShare(tx, token);
    if (!share) return { status: "unavailable" as const };

    const existing = await tx.noteComment.findFirst({
      where: { id: commentId, noteId: share.noteId },
      select: { id: true, authorId: true },
    });

    if (!existing) return { status: "not_found" as const };

    const isOwner = share.note.ownerId === userId;

    if (existing.authorId !== userId && !isOwner) {
      return { status: "forbidden" as const };
    }

    const comment = await tx.noteComment.update({
      where: { id: commentId },
      data: { content, editedAt: new Date() },
      select: commentSelect,
    });

    return { status: "updated" as const, comment };
  });
}

export async function deleteSharedNoteComment(
  token: string,
  commentId: string,
  userId: string
) {
  return prisma.$transaction(async (tx) => {
    const share = await findActiveShare(tx, token);
    if (!share) return { status: "unavailable" as const };

    const existing = await tx.noteComment.findFirst({
      where: { id: commentId, noteId: share.noteId },
      select: { id: true, authorId: true },
    });

    if (!existing) return { status: "not_found" as const };

    const isOwner = share.note.ownerId === userId;

    if (existing.authorId !== userId && !isOwner) {
      return { status: "forbidden" as const };
    }

    await tx.noteComment.delete({ where: { id: commentId } });
    return { status: "deleted" as const };
  });
}
