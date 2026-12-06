import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { getAppUser } from "@/lib/current-user";
import { prisma } from "@/lib/prisma";

export async function POST(
  _: Request,
  {
    params,
  }: {
    params: Promise<{ id: string; versionId: string }>;
  }
) {
  const user = await getAppUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id, versionId } = await params;

  const restored = await prisma.$transaction(async (tx) => {
    // Keep the shared-mutation lock order: Note before dependent records.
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

    if (lockedNotes.length === 0) return null;

    const current = await tx.note.findFirst({
      where: {
        id,
        ownerId: user.id,
        isDeleted: false,
        projectLinks: { none: {} },
      },
    });

    if (!current) return null;

    const version = await tx.noteVersion.findFirst({
      where: {
        id: versionId,
        noteId: id,
      },
    });

    if (!version) return undefined;

    // Preserve the current state before restoring an older version.
    await tx.noteVersion.create({
      data: {
        noteId: id,
        title: current.title,
        content: current.content as Prisma.InputJsonValue,
        plainText: current.plainText,
      },
    });

    const updated = await tx.note.update({
      where: { id },
      data: {
        title: version.title ?? current.title,
        content: version.content as Prisma.InputJsonValue,
        plainText: version.plainText,
      },
      select: {
        id: true,
        title: true,
        content: true,
        plainText: true,
        updatedAt: true,
      },
    });

    await tx.activity.create({
      data: {
        userId: user.id,
        type: "NOTE_UPDATED",
        metadata: {
          noteId: id,
          action: "VERSION_RESTORED",
          versionId,
        },
      },
    });

    return updated;
  });

  if (restored === null) {
    return NextResponse.json({ error: "Note not found" }, { status: 404 });
  }

  if (restored === undefined) {
    return NextResponse.json({ error: "Version not found" }, { status: 404 });
  }

  return NextResponse.json({ note: restored });
}
