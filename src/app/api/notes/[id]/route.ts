import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { getAppUser } from "@/lib/current-user";
import { prisma } from "@/lib/prisma";
import { notePatchInput } from "@/lib/validation";

type Context = { params: Promise<{ id: string }> };

export async function GET(_: Request, { params }: Context) {
  const user = await getAppUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  const note = await prisma.note.findFirst({
    where: { id, ownerId: user.id, isDeleted: false },
    include: { folder: true },
  });

  return note
    ? NextResponse.json({ note })
    : NextResponse.json({ error: "Note not found" }, { status: 404 });
}

export async function PATCH(req: Request, { params }: Context) {
  const user = await getAppUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = notePatchInput.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  const data = parsed.data;
  if (Object.keys(data).length === 0) {
    return NextResponse.json({ error: "No changes were provided." }, { status: 400 });
  }

  const existing = await prisma.note.findFirst({
    where: { id, ownerId: user.id, isDeleted: false },
  });

  if (!existing) {
    return NextResponse.json({ error: "Note not found" }, { status: 404 });
  }

  if (data.folderId) {
    const folder = await prisma.folder.findFirst({
      where: { id: data.folderId, ownerId: user.id },
      select: { id: true },
    });

    if (!folder) {
      return NextResponse.json(
        { error: "Folder not found or access denied." },
        { status: 404 }
      );
    }
  }

  const contentChanged =
    data.title !== undefined ||
    data.content !== undefined ||
    data.plainText !== undefined;

  if (contentChanged) {
    await prisma.noteVersion.create({
      data: {
        noteId: id,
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
    ...(data.plainText !== undefined ? { plainText: data.plainText } : {}),
    ...(data.folderId !== undefined
      ? {
          folder: data.folderId === null
            ? { disconnect: true }
            : { connect: { id: data.folderId } },
        }
      : {}),
    ...(data.isFavorite !== undefined ? { isFavorite: data.isFavorite } : {}),
    ...(data.isArchived !== undefined ? { isArchived: data.isArchived } : {}),
  };

  const note = await prisma.note.update({
    where: { id },
    data: updateData,
    include: { folder: true },
  });

  await prisma.activity.create({
    data: {
      userId: user.id,
      type: "NOTE_UPDATED",
      metadata: { noteId: id },
    },
  });

  return NextResponse.json({ note });
}

export async function DELETE(_: Request, { params }: Context) {
  const user = await getAppUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;

  const result = await prisma.note.updateMany({
    where: { id, ownerId: user.id, isDeleted: false },
    data: { isDeleted: true },
  });

  if (!result.count) {
    return NextResponse.json({ error: "Note not found" }, { status: 404 });
  }

  await prisma.activity.create({
    data: {
      userId: user.id,
      type: "NOTE_DELETED",
      metadata: { noteId: id },
    },
  });

  return NextResponse.json({ ok: true });
}
