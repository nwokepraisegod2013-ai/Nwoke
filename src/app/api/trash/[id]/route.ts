import { NextResponse } from "next/server";
import { getAppUser } from "@/lib/current-user";
import { prisma } from "@/lib/prisma";

type Context = {
  params: Promise<{ id: string }>;
};

export async function PATCH(_: Request, { params }: Context) {
  const user = await getAppUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await params;

  const restored = await prisma.$transaction(async (tx) => {
    const result = await tx.note.updateMany({
      where: {
        id,
        ownerId: user.id,
        isDeleted: true,
      },
      data: {
        isDeleted: false,
        deletedAt: null,
      },
    });

    if (result.count === 0) {
      return false;
    }

    await tx.activity.create({
      data: {
        userId: user.id,
        type: "NOTE_UPDATED",
        metadata: {
          noteId: id,
          action: "restored_from_trash",
        },
      },
    });

    return true;
  });

  if (!restored) {
    return NextResponse.json(
      { error: "Deleted note not found." },
      { status: 404 }
    );
  }

  return NextResponse.json({ ok: true });
}

export async function DELETE(_: Request, { params }: Context) {
  const user = await getAppUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await params;

  const deleted = await prisma.$transaction(async (tx) => {
    const result = await tx.note.deleteMany({
      where: {
        id,
        ownerId: user.id,
        isDeleted: true,
      },
    });

    if (result.count === 0) {
      return false;
    }

    await tx.activity.create({
      data: {
        userId: user.id,
        type: "NOTE_DELETED",
        metadata: {
          noteId: id,
          action: "permanently_deleted_from_trash",
        },
      },
    });

    return true;
  });

  if (!deleted) {
    return NextResponse.json(
      { error: "Deleted note not found." },
      { status: 404 }
    );
  }

  return NextResponse.json({ ok: true });
}