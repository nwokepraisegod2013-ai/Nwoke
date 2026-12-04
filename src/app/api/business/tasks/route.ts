import { NextResponse } from "next/server";
import { z } from "zod";
import { getAppUser } from "@/lib/current-user";
import { prisma } from "@/lib/prisma";
import { getBusinessWorkspaceAccess } from "@/lib/business-access";

const schema = z.object({
  title: z.string().trim().min(2).max(200),
  projectId: z.string().cuid(),
  dueDate: z.string().datetime().nullable().optional(),
});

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
        { error: "Enter a valid task title and project." },
        { status: 400 }
      );
    }

    const project = await prisma.businessProject.findUnique({
      where: { id: parsed.data.projectId },
      select: { id: true, workspaceId: true },
    });

    if (!project) {
      return NextResponse.json({ error: "Project not found." }, { status: 404 });
    }

    const access = await getBusinessWorkspaceAccess(user.id, project.workspaceId);

    if (!access) {
      return NextResponse.json({ error: "Project not found." }, { status: 404 });
    }

    if (!access.canManageTasks) {
      return NextResponse.json(
        { error: "You do not have permission to create tasks in this workspace." },
        { status: 403 }
      );
    }

    const task = await prisma.businessTask.create({
      data: {
        title: parsed.data.title,
        projectId: project.id,
        ...(parsed.data.dueDate !== undefined
          ? { dueDate: parsed.data.dueDate ? new Date(parsed.data.dueDate) : null }
          : {}),
      },
    });

    return NextResponse.json({ task }, { status: 201 });
  } catch {
    return NextResponse.json(
      { error: "Unable to create task." },
      { status: 500 }
    );
  }
}