import { NextResponse } from "next/server";
import { z } from "zod";
import { getAppUser } from "@/lib/current-user";
import { prisma } from "@/lib/prisma";
import {
  getBusinessWorkspaceAccessInTransaction,
  withBusinessWorkspaceLock,
} from "@/lib/business-access";

const schema = z.object({
  title: z.string().trim().min(2).max(200),
  projectId: z.string().cuid(),
  dueDate: z.string().datetime().nullable().optional(),
  priority: z.enum(["LOW", "MEDIUM", "HIGH", "URGENT"]).optional(),
  assigneeId: z.string().cuid().nullable().optional(),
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

    const result = await withBusinessWorkspaceLock(
      project.workspaceId,
      async (tx) => {
        const currentProject = await tx.businessProject.findFirst({
          where: {
            id: project.id,
            workspaceId: project.workspaceId,
          },
          select: { id: true },
        });

        if (!currentProject) {
          return { kind: "not-found" as const };
        }

        const access = await getBusinessWorkspaceAccessInTransaction(
          tx,
          user.id,
          project.workspaceId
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
              id: project.workspaceId,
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

        const task = await tx.businessTask.create({
          data: {
            title: parsed.data.title,
            projectId: currentProject.id,
            priority: parsed.data.priority ?? "MEDIUM",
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
          },
          include: {
            assignee: {
              select: { id: true, name: true, email: true, imageUrl: true },
            },
          },
        });

        return { kind: "created" as const, task };
      }
    );

    if (!result.locked) {
      return NextResponse.json({ error: "Project not found." }, { status: 404 });
    }

    if (result.value.kind === "not-found") {
      return NextResponse.json({ error: "Project not found." }, { status: 404 });
    }

    if (result.value.kind === "forbidden") {
      return NextResponse.json(
        { error: "You do not have permission to create tasks in this workspace." },
        { status: 403 }
      );
    }

    if (result.value.kind === "invalid-assignee") {
      return NextResponse.json(
        { error: "The selected assignee is not an active member of this workspace." },
        { status: 400 }
      );
    }

    return NextResponse.json({ task: result.value.task }, { status: 201 });
  } catch {
    return NextResponse.json(
      { error: "Unable to create task." },
      { status: 500 }
    );
  }
}