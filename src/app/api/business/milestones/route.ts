import { NextResponse } from "next/server";
import { z } from "zod";
import { getAppUser } from "@/lib/current-user";
import { prisma } from "@/lib/prisma";
import {
  getBusinessWorkspaceAccessInTransaction,
  withBusinessWorkspaceLock,
} from "@/lib/business-access";

const schema = z.object({
  title: z.string().trim().min(2).max(160),
  description: z.string().trim().max(2000).nullable().optional(),
  projectId: z.string().cuid(),
  status: z.enum(["PLANNED", "IN_PROGRESS", "COMPLETED", "BLOCKED"]).optional(),
  dueDate: z.string().datetime().nullable().optional(),
});

export async function GET(req: Request) {
  try {
    const user = await getAppUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const projectId = searchParams.get("projectId");

    const milestones = await prisma.businessMilestone.findMany({
      where: {
        project: {
          workspace: {
            OR: [
              { ownerId: user.id },
              { members: { some: { userId: user.id } } },
            ],
          },
          ...(projectId ? { id: projectId } : {}),
        },
      },
      include: {
        project: {
          select: {
            id: true,
            name: true,
            workspace: { select: { id: true, name: true } },
          },
        },
      },
      orderBy: [{ dueDate: "asc" }, { createdAt: "desc" }],
    });

    return NextResponse.json({ milestones });
  } catch {
    return NextResponse.json(
      { error: "Unable to retrieve milestones." },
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
        { error: "Enter a valid milestone title and project." },
        { status: 400 }
      );
    }

    const project = await prisma.businessProject.findUnique({
      where: { id: parsed.data.projectId },
      select: { id: true, workspaceId: true },
    });

    if (!project) {
      return NextResponse.json(
        { error: "Project not found." },
        { status: 404 }
      );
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

        if (!access.canManageProjects) {
          return { kind: "forbidden" as const };
        }

        const status = parsed.data.status ?? "PLANNED";

        const milestone = await tx.businessMilestone.create({
          data: {
            title: parsed.data.title,
            description: parsed.data.description ?? null,
            projectId: currentProject.id,
            status,
            dueDate: parsed.data.dueDate
              ? new Date(parsed.data.dueDate)
              : null,
            completedAt: status === "COMPLETED" ? new Date() : null,
          },
          include: {
            project: {
              select: { id: true, name: true },
            },
          },
        });

        return { kind: "created" as const, milestone };
      }
    );

    if (!result.locked || result.value.kind === "not-found") {
      return NextResponse.json(
        { error: "Project not found." },
        { status: 404 }
      );
    }

    if (result.value.kind === "forbidden") {
      return NextResponse.json(
        { error: "You do not have permission to create milestones in this workspace." },
        { status: 403 }
      );
    }

    return NextResponse.json(
      { milestone: result.value.milestone },
      { status: 201 }
    );
  } catch {
    return NextResponse.json(
      { error: "Unable to create milestone." },
      { status: 500 }
    );
  }
}