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

  const result = await prisma.note.updateMany({
    where: {
      id,
      ownerId: user.id,
      isDeleted: true,
    },
    data: {
      isDeleted: false,
    },
  });

  if (result.count === 0) {
    return NextResponse.json(
      { error: "Deleted note not found." },
      { status: 404 }
    );
  }

  await prisma.activity.create({
    data: {
      userId: user.id,
      type: "NOTE_UPDATED",
      metadata: {
        noteId: id,
        action: "restored_from_trash",
      },
    },
  });

  return NextResponse.json({ ok: true });
}

export async function DELETE(_: Request, { params }: Context) {
  const user = await getAppUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await params;

  const note = await prisma.note.findFirst({
    where: {
      id,
      ownerId: user.id,
      isDeleted: true,
    },
    select: { id: true },
  });

  if (!note) {
    return NextResponse.json(
      { error: "Deleted note not found." },
      { status: 404 }
    );
  }

  await prisma.$transaction(async (tx) => {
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

    await tx.note.deleteMany({
      where: {
        id,
        ownerId: user.id,
        isDeleted: true,
      },
    });
  });

  return NextResponse.json({ ok: true });
}
