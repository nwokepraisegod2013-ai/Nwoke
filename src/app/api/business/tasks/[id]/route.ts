import { NextResponse } from "next/server";
import { z } from "zod";
import { getAppUser } from "@/lib/current-user";
import { prisma } from "@/lib/prisma";
import {
  getBusinessWorkspaceAccessInTransaction,
  withBusinessWorkspaceLock,
} from "@/lib/business-access";

const schema = z.object({
  title: z.string().trim().min(2).max(200).optional(),
  status: z.enum(["TODO", "IN_PROGRESS", "DONE", "BLOCKED"]).optional(),
  dueDate: z.string().datetime().nullable().optional(),
  priority: z.enum(["LOW", "MEDIUM", "HIGH", "URGENT"]).optional(),
  assigneeId: z.string().cuid().nullable().optional(),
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
      ...(parsed.data.priority !== undefined ? { priority: parsed.data.priority } : {}),
      ...(parsed.data.assigneeId !== undefined
        ? { assigneeId: parsed.data.assigneeId }
        : {}),
      ...(parsed.data.dueDate !== undefined
        ? {
            dueDate: parsed.data.dueDate
              ? new Date(parsed.data.dueDate)
              : null,
          }
        : {}),
    };

    const result = await withBusinessWorkspaceLock(
      existing.project.workspaceId,
      async (tx) => {
        const currentTask = await tx.businessTask.findFirst({
          where: {
            id,
            project: { workspaceId: existing.project.workspaceId },
          },
          select: { id: true },
        });

        if (!currentTask) {
          return { kind: "not-found" as const };
        }

        const access = await getBusinessWorkspaceAccessInTransaction(
          tx,
          user.id,
          existing.project.workspaceId
        );

        if (!access) {
          return { kind: "not-found" as const };
        }

        if (!access.canManageTasks) {
          return { kind: "forbidden" as const };
        }

        if (parsed.data.assigneeId) {
          const validAssignee = await tx.businessWorkspace.findFirst({
            where: {
              id: existing.project.workspaceId,
              OR: [
                { ownerId: parsed.data.assigneeId },
                {
                  members: {
                    some: { userId: parsed.data.assigneeId },
                  },
                },
              ],
            },
            select: { id: true },
          });

          if (!validAssignee) {
            return { kind: "invalid-assignee" as const };
          }
        }

        const task = await tx.businessTask.update({
          where: { id: currentTask.id },
          data,
          include: {
            assignee: {
              select: { id: true, name: true, email: true, imageUrl: true },
            },
          },
        });

        return { kind: "updated" as const, task };
      }
    );

    if (!result.locked || result.value.kind === "not-found") {
      return NextResponse.json({ error: "Task not found." }, { status: 404 });
    }

    if (result.value.kind === "forbidden") {
      return NextResponse.json(
        { error: "You do not have permission to update this task." },
        { status: 403 }
      );
    }

    if (result.value.kind === "invalid-assignee") {
      return NextResponse.json(
        { error: "The selected assignee is not an active member of this workspace." },
        { status: 400 }
      );
    }

    return NextResponse.json({ task: result.value.task });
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

    const result = await withBusinessWorkspaceLock(
      existing.project.workspaceId,
      async (tx) => {
        const currentTask = await tx.businessTask.findFirst({
          where: {
            id,
            project: { workspaceId: existing.project.workspaceId },
          },
          select: { id: true },
        });

        if (!currentTask) {
          return { kind: "not-found" as const };
        }

        const access = await getBusinessWorkspaceAccessInTransaction(
          tx,
          user.id,
          existing.project.workspaceId
        );

        if (!access) {
          return { kind: "not-found" as const };
        }

        if (!access.canManageTasks) {
          return { kind: "forbidden" as const };
        }

        await tx.businessTask.delete({ where: { id: currentTask.id } });

        return { kind: "deleted" as const };
      }
    );

    if (!result.locked || result.value.kind === "not-found") {
      return NextResponse.json({ error: "Task not found." }, { status: 404 });
    }

    if (result.value.kind === "forbidden") {
      return NextResponse.json(
        { error: "You do not have permission to delete this task." },
        { status: 403 }
      );
    }

    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json(
      { error: "Unable to delete task." },
      { status: 500 }
    );
  }
}