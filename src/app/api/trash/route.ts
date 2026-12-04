import { NextResponse } from "next/server";
import { getAppUser } from "@/lib/current-user";
import { prisma } from "@/lib/prisma";

export async function GET() {
  const user = await getAppUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const notes = await prisma.note.findMany({
    where: {
      ownerId: user.id,
      isDeleted: true,
    },
    select: {
      id: true,
      title: true,
      plainText: true,
      updatedAt: true,
      createdAt: true,
      isFavorite: true,
      folder: {
        select: { name: true },
      },
    },
    orderBy: { updatedAt: "desc" },
  });

  return NextResponse.json({ notes });
}

export async function DELETE() {
  const user = await getAppUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const deletedCount = await prisma.$transaction(async (tx) => {
    // Lock trashed notes in a stable order before deleting them.
    const lockedNotes = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT "id"
      FROM "Note"
      WHERE "ownerId" = ${user.id}
        AND "isDeleted" = true
      ORDER BY "id"
      FOR UPDATE
    `;

    if (lockedNotes.length === 0) {
      return 0;
    }

    const result = await tx.note.deleteMany({
      where: {
        id: { in: lockedNotes.map((note) => note.id) },
        ownerId: user.id,
        isDeleted: true,
      },
    });

    if (result.count !== lockedNotes.length) {
      throw new Error("Bulk trash deletion count changed while locked.");
    }

    await tx.activity.createMany({
      data: lockedNotes.map((note) => ({
        userId: user.id,
        type: "NOTE_DELETED",
        metadata: {
          noteId: note.id,
          action: "permanently_deleted_from_trash",
        },
      })),
    });

    return result.count;
  });

  return NextResponse.json({
    ok: true,
    deletedCount,
  });
}
