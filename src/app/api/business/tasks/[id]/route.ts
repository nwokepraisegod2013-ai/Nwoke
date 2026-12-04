import { NextResponse } from "next/server";
import { z } from "zod";
import { getAppUser } from "@/lib/current-user";
import { prisma } from "@/lib/prisma";
import { getBusinessWorkspaceAccess } from "@/lib/business-access";

const schema = z.object({
  title: z.string().trim().min(2).max(200).optional(),
  status: z.enum(["TODO", "IN_PROGRESS", "DONE", "BLOCKED"]).optional(),
  dueDate: z.string().datetime().nullable().optional(),
});

type Context = { params: Promise<{ id: string }> };

export async function PATCH(req: Request, { params }: Context) {
  try {
    const user = await getAppUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;

    const existing = await prisma.businessTask.findUnique({
      where: { id },
      select: {
        id: true,
        project: { select: { workspaceId: true } },
      },
    });

    if (!existing) {
      return NextResponse.json({ error: "Task not found." }, { status: 404 });
    }

    const access = await getBusinessWorkspaceAccess(
      user.id,
      existing.project.workspaceId
    );

    if (!access) {
      return NextResponse.json({ error: "Task not found." }, { status: 404 });
    }

    if (!access.canManageTasks) {
      return NextResponse.json(
        { error: "You do not have permission to update this task." },
        { status: 403 }
      );
    }

    const body = await req.json().catch(() => null);
    const parsed = schema.safeParse(body);

    if (!parsed.success || Object.keys(parsed.data || {}).length === 0) {
      return NextResponse.json(
        { error: "Provide valid task details." },
        { status: 400 }
      );
    }

    const data = {
      ...(parsed.data.title !== undefined ? { title: parsed.data.title } : {}),
      ...(parsed.data.status !== undefined ? { status: parsed.data.status } : {}),
      ...(parsed.data.dueDate !== undefined
        ? { dueDate: parsed.data.dueDate ? new Date(parsed.data.dueDate) : null }
        : {}),
    };

    const task = await prisma.businessTask.update({
      where: { id },
      data,
    });

    return NextResponse.json({ task });
  } catch {
    return NextResponse.json(
      { error: "Unable to update task." },
      { status: 500 }
    );
  }
}

export async function DELETE(_req: Request, { params }: Context) {
  try {
    const user = await getAppUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;

    const existing = await prisma.businessTask.findUnique({
      where: { id },
      select: {
        id: true,
        project: { select: { workspaceId: true } },
      },
    });

    if (!existing) {
      return NextResponse.json({ error: "Task not found." }, { status: 404 });
    }

    const access = await getBusinessWorkspaceAccess(
      user.id,
      existing.project.workspaceId
    );

    if (!access) {
      return NextResponse.json({ error: "Task not found." }, { status: 404 });
    }

    if (!access.canManageTasks) {
      return NextResponse.json(
        { error: "You do not have permission to delete this task." },
        { status: 403 }
      );
    }

    await prisma.businessTask.delete({ where: { id } });

    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json(
      { error: "Unable to delete task." },
      { status: 500 }
    );
  }
}