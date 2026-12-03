import { NextResponse } from "next/server";
import { getAppUser } from "@/lib/current-user";
import { prisma } from "@/lib/prisma";
import { folderInput } from "@/lib/validation";

type Context = { params: Promise<{ id: string }> };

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

  const parsed = folderInput.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const existing = await prisma.folder.findFirst({
    where: { id, ownerId: user.id },
  });

  if (!existing) {
    return NextResponse.json({ error: "Folder not found" }, { status: 404 });
  }

  try {
    const folder = await prisma.folder.update({
      where: { id },
      data: { name: parsed.data.name },
    });

    return NextResponse.json({ folder });
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "P2002"
    ) {
      return NextResponse.json(
        { error: "You already have a folder with that name." },
        { status: 409 }
      );
    }

    throw error;
  }
}

export async function DELETE(_: Request, { params }: Context) {
  const user = await getAppUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await params;

  const folder = await prisma.folder.findFirst({
    where: { id, ownerId: user.id },
    select: { id: true },
  });

  if (!folder) {
    return NextResponse.json({ error: "Folder not found" }, { status: 404 });
  }

  // Unassign notes before deleting the folder.
  await prisma.$transaction([
    prisma.note.updateMany({
      where: { folderId: id, ownerId: user.id },
      data: { folderId: null },
    }),
    prisma.folder.delete({ where: { id } }),
  ]);

  return NextResponse.json({ ok: true });
}
