import { NextResponse } from "next/server";
import { getAppUser } from "@/lib/current-user";
import { prisma } from "@/lib/prisma";

type Context = {
  params: Promise<{ id: string; shareId: string }>;
};

export async function DELETE(_: Request, { params }: Context) {
  const user = await getAppUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id, shareId } = await params;
  const revokedAt = new Date();

  const result = await prisma.$transaction(async (tx) => {
    // Keep the shared-mutation lock order: Note -> NoteShare.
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

    if (lockedNotes.length === 0) return false;

    const note = await tx.note.findFirst({
      where: {
        id,
        ownerId: user.id,
        isDeleted: false,
        projectLinks: { none: {} },
      },
      select: { id: true },
    });

    if (!note) return false;

    const lockedShares = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT "id"
      FROM "NoteShare"
      WHERE "id" = ${shareId}
        AND "noteId" = ${id}
      FOR UPDATE
    `;

    if (lockedShares.length === 0) return false;

    const updated = await tx.noteShare.updateMany({
      where: {
        id: shareId,
        noteId: id,
        revokedAt: null,
      },
      data: { revokedAt },
    });

    if (updated.count === 0) return false;

    await tx.activity.create({
      data: {
        userId: user.id,
        type: "NOTE_SHARED",
        metadata: {
          noteId: id,
          shareId,
          action: "SHARE_REVOKED",
        },
      },
    });

    return true;
  });

  if (!result) {
    return NextResponse.json(
      { error: "Share link not found or already revoked." },
      { status: 404 }
    );
  }

  return NextResponse.json({ ok: true });
}
