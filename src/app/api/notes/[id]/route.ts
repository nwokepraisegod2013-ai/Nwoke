import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { getAppUser } from "@/lib/current-user";
import { prisma } from "@/lib/prisma";
import { notePatchInput } from "@/lib/validation";

type Context = { params: Promise<{ id: string }> };

export async function GET(_: Request, { params }: Context) {
  const user = await getAppUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await params;

  const note = await prisma.note.findFirst({
    where: {
      id,
      ownerId: user.id,
      isDeleted: false,
      projectLinks: { none: {} },
    },
    include: { folder: true },
  });

  return note
    ? NextResponse.json({ note })
    : NextResponse.json({ error: "Note not found" }, { status: 404 });
}

export async function PATCH(req: Request, { params }: Context) {
  const user = await getAppUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await params;

  let body: unknown;

  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = notePatchInput.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const data = parsed.data;

  if (Object.keys(data).length === 0) {
    return NextResponse.json(
      { error: "No changes were provided." },
      { status: 400 }
    );
  }

  try {
    const result = await prisma.$transaction(async (tx) => {
      // Lock the destination folder before the note. Folder deletion uses
      // the same Folder -> Note order.
      if (data.folderId) {
        const lockedFolders = await tx.$queryRaw<Array<{ id: string }>>`
          SELECT "id"
          FROM "Folder"
          WHERE "id" = ${data.folderId}
            AND "ownerId" = ${user.id}
          FOR UPDATE
        `;

        if (lockedFolders.length === 0) {
          return { kind: "folder_not_found" as const };
        }
      }

      // Serialize note mutations before reading the current version.
      const lockedNotes = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT "id"
        FROM "Note"
        WHERE "id" = ${id}
          AND "ownerId" = ${user.id}
          AND "isDeleted" = false
          AND NOT EXISTS (
            SELECT 1
            FROM "BusinessProjectNote"
            WHERE "BusinessProjectNote"."noteId" = "Note"."id"
          )
        FOR UPDATE
      `;

      if (lockedNotes.length === 0) {
        return { kind: "note_not_found" as const };
      }

      const existing = await tx.note.findFirst({
        where: {
          id,
          ownerId: user.id,
          isDeleted: false,
          projectLinks: { none: {} },
        },
      });

      if (!existing) {
        return { kind: "note_not_found" as const };
      }

      const contentChanged =
        (data.title !== undefined && data.title !== existing.title) ||
        (data.plainText !== undefined &&
          data.plainText !== existing.plainText) ||
        (data.content !== undefined &&
          JSON.stringify(data.content) !== JSON.stringify(existing.content));

      if (contentChanged && !data.expectedUpdatedAt) {
        return { kind: "precondition_required" as const };
      }

      if (
        contentChanged &&
        data.expectedUpdatedAt &&
        new Date(data.expectedUpdatedAt).getTime() !==
          existing.updatedAt.getTime()
      ) {
        return {
          kind: "conflict" as const,
          updatedAt: existing.updatedAt.toISOString(),
        };
      }


      if (contentChanged) {
        await tx.noteVersion.create({
          data: {
            noteId: id,
            title: existing.title,
            content: existing.content as Prisma.InputJsonValue,
            plainText: existing.plainText,
          },
        });
      }

      const updateData: Prisma.NoteUpdateInput = {
        ...(data.title !== undefined ? { title: data.title } : {}),
        ...(data.content !== undefined
          ? { content: data.content as Prisma.InputJsonValue }
          : {}),
        ...(data.plainText !== undefined
          ? { plainText: data.plainText }
          : {}),
        ...(data.folderId !== undefined
          ? {
              folder:
                data.folderId === null
                  ? { disconnect: true }
                  : { connect: { id: data.folderId } },
            }
          : {}),
        ...(data.isFavorite !== undefined
          ? { isFavorite: data.isFavorite }
          : {}),
        ...(data.isArchived !== undefined
          ? { isArchived: data.isArchived }
          : {}),
      };

      const updated = await tx.note.update({
        where: { id },
        data: updateData,
        include: { folder: true },
      });

      await tx.activity.create({
        data: {
          userId: user.id,
          type: "NOTE_UPDATED",
          metadata: { noteId: id },
        },
      });

      return { kind: "success" as const, note: updated };
    });

    if (result.kind === "folder_not_found") {
      return NextResponse.json(
        { error: "Folder not found or access denied." },
        { status: 404 }
      );
    }

    if (result.kind === "note_not_found") {
      return NextResponse.json(
        { error: "Note not found" },
        { status: 404 }
      );
    }

    if (result.kind === "precondition_required") {
      return NextResponse.json(
        { error: "A current note version timestamp is required for content changes." },
        { status: 428 }
      );
    }

    if (result.kind === "conflict") {
      return NextResponse.json(
        {
          error: "This note was updated elsewhere. Preserve your draft and reload the latest version before saving.",
          updatedAt: result.updatedAt,
        },
        { status: 409 }
      );
    }

    return NextResponse.json({ note: result.note });
  } catch (error) {
    console.error("Note update failed:", error);

    return NextResponse.json(
      { error: "Could not update this note. Please try again." },
      { status: 500 }
    );
  }
}

export async function DELETE(_: Request, { params }: Context) {
  const user = await getAppUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await params;
  const deletedAt = new Date();

  const result = await prisma.$transaction(async (tx) => {
    const updated = await tx.note.updateMany({
      where: {
        id,
        ownerId: user.id,
        isDeleted: false,
        projectLinks: { none: {} },
      },
      data: {
        isDeleted: true,
        deletedAt,
      },
    });

    if (updated.count === 0) {
      return false;
    }

    await tx.noteShare.updateMany({
      where: {
        noteId: id,
        revokedAt: null,
      },
      data: { revokedAt: deletedAt },
    });

    await tx.activity.create({
      data: {
        userId: user.id,
        type: "NOTE_DELETED",
        metadata: { noteId: id },
      },
    });

    return true;
  });

  if (!result) {
    return NextResponse.json(
      { error: "Note not found" },
      { status: 404 }
    );
  }

  return NextResponse.json({ ok: true });
}
