import { NextResponse } from "next/server";
import { randomBytes } from "crypto";
import { getAppUser } from "@/lib/current-user";
import { prisma } from "@/lib/prisma";

type Context = { params: Promise<{ id: string }> };

const allowedExpiryDays = [1, 7, 30] as const;

export async function GET(request: Request, { params }: Context) {
  const user = await getAppUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await params;

  const note = await prisma.note.findFirst({
    where: { id, ownerId: user.id, isDeleted: false, projectLinks: { none: {} } },
    select: { id: true },
  });

  if (!note) {
    return NextResponse.json({ error: "Note not found" }, { status: 404 });
  }

  const shares = await prisma.noteShare.findMany({
    where: { noteId: id },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      token: true,
      permission: true,
      expiresAt: true,
      revokedAt: true,
      createdAt: true,
    },
  });

  const configuredBase = process.env.NEXT_PUBLIC_APP_URL;
  const base = configuredBase
    ? new URL(configuredBase)
    : new URL(request.url);

  return NextResponse.json({
    shares: shares.map((share) => ({
      id: share.id,
      url: new URL(`/share/${share.token}`, base).toString(),
      permission: share.permission,
      expiresAt: share.expiresAt,
      revokedAt: share.revokedAt,
      createdAt: share.createdAt,
    })),
  });
}

export async function POST(request: Request, { params }: Context) {
  const user = await getAppUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await params;

  let body: unknown;

  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json({ error: "Invalid share settings" }, { status: 400 });
  }

  const settings = body as Record<string, unknown>;
  const permission = settings.permission;
  const expiryDays = settings.expiryDays;

  if (permission !== "VIEW" && permission !== "EDIT") {
    return NextResponse.json(
      { error: "Permission must be VIEW or EDIT." },
      { status: 400 }
    );
  }

  if (
    expiryDays !== null &&
    expiryDays !== undefined &&
    !allowedExpiryDays.includes(expiryDays as 1 | 7 | 30)
  ) {
    return NextResponse.json(
      { error: "Expiry must be never, 1 day, 7 days, or 30 days." },
      { status: 400 }
    );
  }

  const token = randomBytes(32).toString("hex");
  const expiresAt =
    expiryDays === null || expiryDays === undefined
      ? null
      : new Date(Date.now() + Number(expiryDays) * 24 * 60 * 60 * 1000);

  try {
    const share = await prisma.$transaction(async (tx) => {
      // Serialize share creation against note deletion and other mutations.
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

      if (lockedNotes.length === 0) {
        return null;
      }

      const note = await tx.note.findFirst({
        where: { id, ownerId: user.id, isDeleted: false, projectLinks: { none: {} } },
        select: { id: true },
      });

      if (!note) {
        return null;
      }

      const created = await tx.noteShare.create({
        data: {
          noteId: id,
          token,
          permission,
          expiresAt,
        },
        select: {
          id: true,
          permission: true,
          expiresAt: true,
          createdAt: true,
        },
      });

      await tx.activity.create({
        data: {
          userId: user.id,
          type: "NOTE_SHARED",
          metadata: {
            noteId: id,
            shareId: created.id,
            permission,
            expiresAt: expiresAt?.toISOString() ?? null,
          },
        },
      });

      return created;
    });

    if (!share) {
      return NextResponse.json({ error: "Note not found" }, { status: 404 });
    }

    const configuredBase = process.env.NEXT_PUBLIC_APP_URL;
    const base = configuredBase
      ? new URL(configuredBase)
      : new URL(request.url);

    return NextResponse.json(
      {
        share: {
          ...share,
          url: new URL(`/share/${token}`, base).toString(),
        },
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("Share creation failed:", error);

    return NextResponse.json(
      { error: "Could not create this share link." },
      { status: 500 }
    );
  }
}
