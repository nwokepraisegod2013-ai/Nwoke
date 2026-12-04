import { NextResponse } from "next/server";
import { z } from "zod";
import { getAppUser } from "@/lib/current-user";
import { prisma } from "@/lib/prisma";

const schema = z.object({
  name: z.string().trim().min(2).max(100),
  description: z.string().max(500).optional(),
});

export async function GET() {
  try {
    const user = await getAppUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const records = await prisma.businessWorkspace.findMany({
      where: {
        OR: [
          { ownerId: user.id },
          { members: { some: { userId: user.id } } },
        ],
      },
      select: {
        id: true,
        name: true,
        description: true,
        ownerId: true,
        members: {
          where: { userId: user.id },
          select: { role: true },
          take: 1,
        },
        createdAt: true,
      },
      orderBy: { createdAt: "desc" },
    });

    const workspaces = records.map(({ ownerId, members, ...workspace }) => ({
      ...workspace,
      role: ownerId === user.id ? "OWNER" : members[0]?.role ?? null,
      isOwner: ownerId === user.id,
    }));

    return NextResponse.json({ workspaces });
  } catch {
    return NextResponse.json(
      { error: "Unable to retrieve workspaces." },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  try {
    const user = await getAppUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await req.json().catch(() => null);
    const parsed = schema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Enter a valid workspace name." },
        { status: 400 }
      );
    }

    const workspace = await prisma.businessWorkspace.create({
      data: { ...parsed.data, ownerId: user.id },
    });

    return NextResponse.json({ workspace }, { status: 201 });
  } catch {
    return NextResponse.json(
      { error: "Unable to create workspace." },
      { status: 500 }
    );
  }
}