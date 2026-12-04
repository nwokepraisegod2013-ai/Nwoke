import { NextResponse } from "next/server";
import { z } from "zod";
import { getAppUser } from "@/lib/current-user";
import { prisma } from "@/lib/prisma";
import { getBusinessWorkspaceAccess } from "@/lib/business-access";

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
        status: true,
        project: { select: { workspaceId: true } },
      },
    });

    if (!existing) {
      return NextResponse.json(
        { error: "Milestone not found." },
        { status: 404 }
      );
    }

    const access = await getBusinessWorkspaceAccess(
      user.id,
      existing.project.workspaceId
    );

    if (!access) {
      return NextResponse.json(
        { error: "Milestone not found." },
        { status: 404 }
      );
    }

    if (!access.canManageProjects) {
      return NextResponse.json(
        { error: "You do not have permission to update this milestone." },
        { status: 403 }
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
                ? existing.status === "COMPLETED"
                  ? undefined
                  : new Date()
                : null,
          }
        : {}),
    };

    const milestone = await prisma.businessMilestone.update({
      where: { id },
      data,
      include: {
        project: {
          select: { id: true, name: true },
        },
      },
    });

    return NextResponse.json({ milestone });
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

    const access = await getBusinessWorkspaceAccess(
      user.id,
      existing.project.workspaceId
    );

    if (!access) {
      return NextResponse.json(
        { error: "Milestone not found." },
        { status: 404 }
      );
    }

    if (!access.canManageProjects) {
      return NextResponse.json(
        { error: "You do not have permission to delete this milestone." },
        { status: 403 }
      );
    }

    await prisma.businessMilestone.delete({ where: { id } });

    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json(
      { error: "Unable to delete milestone." },
      { status: 500 }
    );
  }
}