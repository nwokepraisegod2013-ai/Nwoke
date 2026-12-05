import { NextResponse } from "next/server";
import { z } from "zod";
import { getAppUser } from "@/lib/current-user";
import { prisma } from "@/lib/prisma";
import {
  getBusinessWorkspaceAccessInTransaction,
  withBusinessWorkspaceLock,
} from "@/lib/business-access";

const schema = z.object({
  title: z.string().trim().min(2).max(160).optional(),
  description: z.string().trim().max(2000).nullable().optional(),
  status: z.enum(["PLANNED", "IN_PROGRESS", "COMPLETED", "BLOCKED"]).optional(),
  dueDate: z.string().datetime().nullable().optional(),
});

type Context = { params: Promise<{ id: string }> };

export async function GET(_req: Request, { params }: Context) {
  try {
    const user = await getAppUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;

    const milestone = await prisma.businessMilestone.findFirst({
      where: {
        id,
        project: {
          workspace: {
            OR: [
              { ownerId: user.id },
              { members: { some: { userId: user.id } } },
            ],
          },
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
    });

    if (!milestone) {
      return NextResponse.json(
        { error: "Milestone not found." },
        { status: 404 }
      );
    }

    return NextResponse.json({ milestone });
  } catch {
    return NextResponse.json(
      { error: "Unable to retrieve milestone." },
      { status: 500 }
    );
  }
}

export async function PATCH(req: Request, { params }: Context) {
  try {
    const user = await getAppUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;

    const existing = await prisma.businessMilestone.findUnique({
      where: { id },
      select: {
        id: true,
        project: { select: { workspaceId: true } },
      },
    });

    if (!existing) {
      return NextResponse.json(
        { error: "Milestone not found." },
        { status: 404 }
      );
    }

    const body = await req.json().catch(() => null);
    const parsed = schema.safeParse(body);

    if (!parsed.success || Object.keys(parsed.data || {}).length === 0) {
      return NextResponse.json(
        { error: "Provide valid milestone details." },
        { status: 400 }
      );
    }

    const result = await withBusinessWorkspaceLock(
      existing.project.workspaceId,
      async (tx) => {
        const currentMilestone = await tx.businessMilestone.findFirst({
          where: {
            id,
            project: { workspaceId: existing.project.workspaceId },
          },
          select: {
            id: true,
            status: true,
          },
        });

        if (!currentMilestone) {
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

        if (!access.canManageProjects) {
          return { kind: "forbidden" as const };
        }

        const data = {
          ...(parsed.data.title !== undefined
            ? { title: parsed.data.title }
            : {}),
          ...(parsed.data.description !== undefined
            ? { description: parsed.data.description }
            : {}),
          ...(parsed.data.dueDate !== undefined
            ? {
                dueDate: parsed.data.dueDate
                  ? new Date(parsed.data.dueDate)
                  : null,
              }
            : {}),
          ...(parsed.data.status !== undefined
            ? {
                status: parsed.data.status,
                completedAt:
                  parsed.data.status === "COMPLETED"
                    ? currentMilestone.status === "COMPLETED"
                      ? undefined
                      : new Date()
                    : null,
              }
            : {}),
        };

        const milestone = await tx.businessMilestone.update({
          where: { id: currentMilestone.id },
          data,
          include: {
            project: {
              select: { id: true, name: true },
            },
          },
        });

        return { kind: "updated" as const, milestone };
      }
    );

    if (!result.locked || result.value.kind === "not-found") {
      return NextResponse.json(
        { error: "Milestone not found." },
        { status: 404 }
      );
    }

    if (result.value.kind === "forbidden") {
      return NextResponse.json(
        { error: "You do not have permission to update this milestone." },
        { status: 403 }
      );
    }

    return NextResponse.json({ milestone: result.value.milestone });
  } catch {
    return NextResponse.json(
      { error: "Unable to update milestone." },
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

    const existing = await prisma.businessMilestone.findUnique({
      where: { id },
      select: {
        id: true,
        project: { select: { workspaceId: true } },
      },
    });

    if (!existing) {
      return NextResponse.json(
        { error: "Milestone not found." },
        { status: 404 }
      );
    }

    const result = await withBusinessWorkspaceLock(
      existing.project.workspaceId,
      async (tx) => {
        const currentMilestone = await tx.businessMilestone.findFirst({
          where: {
            id,
            project: { workspaceId: existing.project.workspaceId },
          },
          select: { id: true },
        });

        if (!currentMilestone) {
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

        if (!access.canManageProjects) {
          return { kind: "forbidden" as const };
        }

        await tx.businessMilestone.delete({
          where: { id: currentMilestone.id },
        });

        return { kind: "deleted" as const };
      }
    );

    if (!result.locked || result.value.kind === "not-found") {
      return NextResponse.json(
        { error: "Milestone not found." },
        { status: 404 }
      );
    }

    if (result.value.kind === "forbidden") {
      return NextResponse.json(
        { error: "You do not have permission to delete this milestone." },
        { status: 403 }
      );
    }

    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json(
      { error: "Unable to delete milestone." },
      { status: 500 }
    );
  }
}