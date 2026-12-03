import { NextResponse } from "next/server";
import { getAppUser } from "@/lib/current-user";
import { prisma } from "@/lib/prisma";
import { folderInput } from "@/lib/validation";

export async function GET() {
  const user = await getAppUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const folders = await prisma.folder.findMany({
    where: { ownerId: user.id },
    include: {
      notes: {
        where: {
          ownerId: user.id,
          isDeleted: false,
          isArchived: false,
        },
        select: {
          id: true,
          title: true,
          plainText: true,
          updatedAt: true,
        },
        orderBy: { updatedAt: "desc" },
      },
    },
    orderBy: { name: "asc" },
  });

  return NextResponse.json({ folders });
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

  const parsed = folderInput.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.flatten() },
      { status: 400 }
    );
  }

  try {
    const folder = await prisma.folder.create({
      data: {
        name: parsed.data.name,
        ownerId: user.id,
      },
    });

    return NextResponse.json({ folder }, { status: 201 });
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
