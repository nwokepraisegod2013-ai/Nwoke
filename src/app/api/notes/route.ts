import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { getAppUser } from "@/lib/current-user";
import { prisma } from "@/lib/prisma";
import { noteInput } from "@/lib/validation";

export async function GET(req: NextRequest) {
  const user = await getAppUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const query = req.nextUrl.searchParams.get("q")?.trim().slice(0, 120) ?? "";
  const folderId = req.nextUrl.searchParams.get("folderId");

  const notes = await prisma.note.findMany({
    where: {
      ownerId: user.id,
      isDeleted: false,
      isArchived: false,
      projectLinks: { none: {} },
      ...(folderId ? { folderId } : {}),
      ...(query
        ? {
            OR: [
              { title: { contains: query, mode: "insensitive" } },
              { plainText: { contains: query, mode: "insensitive" } },
            ],
          }
        : {}),
    },
    orderBy: { updatedAt: "desc" },
    take: 100,
    include: {
      folder: {
        select: { id: true, name: true },
      },
    },
  });

  return NextResponse.json({ notes });
}

export async function POST(req: Request) {
  const user = await getAppUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: unknown;

  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = noteInput.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const note = await prisma.$transaction(async (tx) => {
    if (parsed.data.folderId) {
      const lockedFolders = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT "id"
        FROM "Folder"
        WHERE "id" = ${parsed.data.folderId}
          AND "ownerId" = ${user.id}
        FOR UPDATE
      `;

      if (lockedFolders.length === 0) {
        return null;
      }
    }

    const created = await tx.note.create({
      data: {
        ownerId: user.id,
        title: parsed.data.title || "Untitled note",
        content: parsed.data.content as Prisma.InputJsonValue,
        plainText: parsed.data.plainText || "",
        folderId: parsed.data.folderId ?? null,
      },
      include: {
        folder: {
          select: { id: true, name: true },
        },
      },
    });

    await tx.activity.create({
      data: {
        userId: user.id,
        type: "NOTE_CREATED",
        metadata: { noteId: created.id },
      },
    });

    return created;
  });

  if (!note) {
    return NextResponse.json(
      { error: "Folder not found or access denied." },
      { status: 404 }
    );
  }

  return NextResponse.json({ note }, { status: 201 });
}
