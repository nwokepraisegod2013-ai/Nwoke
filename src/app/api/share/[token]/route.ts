import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/prisma";

type Context = { params: Promise<{ token: string }> };

const sharedNoteInput = z.object({
  title: z.string().trim().min(1).max(180).optional(),
  content: z.record(z.string(), z.unknown()).optional(),
  plainText: z.string().max(500_000).optional(),
}).strict().refine(
  (value) => Object.keys(value).length > 0,
  { message: "At least one note field must be provided." }
);

export async function PATCH(request: Request, { params }: Context) {
  const { token } = await params;

  if (!/^[a-f0-9]{64}$/.test(token)) {
    return NextResponse.json({ error: "Share link is unavailable." }, { status: 404 });
  }

  let body: unknown;

  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = sharedNoteInput.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const data = parsed.data;
  const now = new Date();

  try {
    const result = await prisma.$transaction(async (tx) => {
      // Discover the note ID first; acquire locks in Note -> NoteShare order.
      const candidateShare = await tx.noteShare.findUnique({
        where: { token },
        select: { noteId: true },
      });

      if (!candidateShare) {
        return { status: "unavailable" as const };
      }

      const lockedNotes = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT "id"
        FROM "Note"
        WHERE "id" = ${candidateShare.noteId}
          AND "isDeleted" = false
          AND NOT EXISTS (
            SELECT 1
            FROM "BusinessProjectNote"
            WHERE "BusinessProjectNote"."noteId" = "Note"."id"
          )
        FOR UPDATE
      `;

      if (lockedNotes.length === 0) {
        return { status: "unavailable" as const };
      }

      const lockedShares = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT "id"
        FROM "NoteShare"
        WHERE "token" = ${token}
          AND "noteId" = ${candidateShare.noteId}
        FOR UPDATE
      `;

      if (lockedShares.length === 0) {
        return { status: "unavailable" as const };
      }

      // Revalidate the share after both locks have been acquired.
      const share = await tx.noteShare.findFirst({
        where: {
          token,
          noteId: candidateShare.noteId,
          revokedAt: null,
          OR: [
            { expiresAt: null },
            { expiresAt: { gt: now } },
          ],
          note: { isDeleted: false, projectLinks: { none: {} } },
        },
        include: {
          note: true,
        },
      });

      if (!share) {
        return { status: "unavailable" as const };
      }

      if (share.permission !== "EDIT") {
        return { status: "forbidden" as const };
      }

      const existing = share.note;

      const contentChanged =
        (data.title !== undefined && data.title !== existing.title) ||
        (data.plainText !== undefined && data.plainText !== existing.plainText) ||
        (data.content !== undefined &&
          JSON.stringify(data.content) !== JSON.stringify(existing.content));

      if (!contentChanged) {
        return {
          status: "unchanged" as const,
          updatedAt: existing.updatedAt,
        };
      }

      await tx.noteVersion.create({
        data: {
          noteId: existing.id,
          title: existing.title,
          content: existing.content as Prisma.InputJsonValue,
          plainText: existing.plainText,
        },
      });

      const updateData: Prisma.NoteUpdateInput = {
        ...(data.title !== undefined ? { title: data.title } : {}),
        ...(data.content !== undefined
          ? { content: data.content as Prisma.InputJsonValue }
          : {}),
        ...(data.plainText !== undefined
          ? { plainText: data.plainText }
          : {}),
      };

      const updated = await tx.note.update({
        where: { id: existing.id },
        data: updateData,
        select: {
          title: true,
          updatedAt: true,
        },
      });

      await tx.activity.create({
        data: {
          userId: existing.ownerId,
          type: "NOTE_UPDATED",
          metadata: {
            noteId: existing.id,
            action: "SHARED_EDIT",
            shareId: share.id,
          },
        },
      });

      return {
        status: "updated" as const,
        title: updated.title,
        updatedAt: updated.updatedAt,
      };
    });

    if (result.status === "unavailable") {
      return NextResponse.json(
        { error: "Share link is unavailable." },
        { status: 404 }
      );
    }

    if (result.status === "forbidden") {
      return NextResponse.json(
        { error: "This share link only allows viewing." },
        { status: 403 }
      );
    }

    return NextResponse.json({
      ok: true,
      updatedAt: result.updatedAt,
    });
  } catch (error) {
    console.error("Shared note update failed:", error);

    return NextResponse.json(
      { error: "Could not save this shared note. Please try again." },
      { status: 500 }
    );
  }
}
