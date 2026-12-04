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

  try {
    const folder = await prisma.$transaction(async (tx) => {
      const lockedFolders = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT "id"
        FROM "Folder"
        WHERE "id" = ${id}
          AND "ownerId" = ${user.id}
        FOR UPDATE
      `;

      if (lockedFolders.length === 0) {
        return null;
      }

      return tx.folder.update({
        where: { id },
        data: { name: parsed.data.name },
      });
    });

    if (!folder) {
      return NextResponse.json({ error: "Folder not found" }, { status: 404 });
    }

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

  // Lock the folder before touching its notes. Note assignment uses the
  // same Folder -> Note lock order to avoid delete/reassignment deadlocks.
  const deleted = await prisma.$transaction(async (tx) => {
    const lockedFolders = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT "id"
      FROM "Folder"
      WHERE "id" = ${id}
        AND "ownerId" = ${user.id}
      FOR UPDATE
    `;

    if (lockedFolders.length === 0) {
      return false;
    }

    await tx.note.updateMany({
      where: { folderId: id, ownerId: user.id },
      data: { folderId: null },
    });

    const result = await tx.folder.deleteMany({
      where: { id, ownerId: user.id },
    });

    return result.count === 1;
  });

  if (!deleted) {
    return NextResponse.json({ error: "Folder not found" }, { status: 404 });
  }

  return NextResponse.json({ ok: true });
}
