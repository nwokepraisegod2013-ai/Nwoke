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

  const deletedNotes = await prisma.note.findMany({
    where: {
      ownerId: user.id,
      isDeleted: true,
    },
    select: { id: true },
  });

  if (deletedNotes.length === 0) {
    return NextResponse.json({ ok: true, deletedCount: 0 });
  }

  await prisma.$transaction(async (tx) => {
    await tx.activity.createMany({
      data: deletedNotes.map((note) => ({
        userId: user.id,
        type: "NOTE_DELETED",
        metadata: {
          noteId: note.id,
          action: "permanently_deleted_from_trash",
        },
      })),
    });

    await tx.note.deleteMany({
      where: {
        ownerId: user.id,
        isDeleted: true,
      },
    });
  });

  return NextResponse.json({
    ok: true,
    deletedCount: deletedNotes.length,
  });
}
