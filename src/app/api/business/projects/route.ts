import { NextResponse } from "next/server";
import { z } from "zod";
import { getAppUser } from "@/lib/current-user";
import { prisma } from "@/lib/prisma";
import { getBusinessWorkspaceAccess } from "@/lib/business-access";

const schema = z.object({
  name: z.string().trim().min(2).max(120),
  workspaceId: z.string().cuid(),
});

export async function GET() {
  try {
    const user = await getAppUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const projects = await prisma.businessProject.findMany({
      where: {
        workspace: {
          OR: [
            { ownerId: user.id },
            { members: { some: { userId: user.id } } },
          ],
        },
      },
      include: {
        workspace: { select: { id: true, name: true } },
        tasks: { orderBy: { createdAt: "desc" } },
      },
      orderBy: { createdAt: "desc" },
    });

    return NextResponse.json({ projects });
  } catch {
    return NextResponse.json(
      { error: "Unable to retrieve projects." },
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
        { error: "Enter a valid project name and workspace." },
        { status: 400 }
      );
    }

    const access = await getBusinessWorkspaceAccess(
      user.id,
      parsed.data.workspaceId
    );

    if (!access) {
      return NextResponse.json({ error: "Workspace not found." }, { status: 404 });
    }

    if (!access.canManageProjects) {
      return NextResponse.json(
        { error: "You do not have permission to create projects in this workspace." },
        { status: 403 }
      );
    }

    const project = await prisma.businessProject.create({
      data: {
        name: parsed.data.name,
        workspaceId: parsed.data.workspaceId,
      },
      include: { tasks: true },
    });

    return NextResponse.json({ project }, { status: 201 });
  } catch {
    return NextResponse.json(
      { error: "Unable to create project." },
      { status: 500 }
    );
  }
}