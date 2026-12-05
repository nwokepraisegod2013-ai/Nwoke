import { NextResponse } from "next/server";
import { z } from "zod";
import { getAppUser } from "@/lib/current-user";
import { prisma } from "@/lib/prisma";
import {
  getBusinessWorkspaceAccessInTransaction,
  withBusinessWorkspaceLock,
} from "@/lib/business-access";

const schema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  status: z.enum(["ACTIVE", "COMPLETED", "ON_HOLD", "ARCHIVED"]).optional(),
});

type Context = { params: Promise<{ id: string }> };

export async function PATCH(req: Request, { params }: Context) {
  try {
    const user = await getAppUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;
    const body = await req.json().catch(() => null);
    const parsed = schema.safeParse(body);

    if (!parsed.success || Object.keys(parsed.data || {}).length === 0) {
      return NextResponse.json(
        { error: "Provide a valid project name or status." },
        { status: 400 }
      );
    }

    const existing = await prisma.businessProject.findFirst({
      where: { id },
      select: { id: true, workspaceId: true },
    });

    if (!existing) {
      return NextResponse.json(
        { error: "Project not found." },
        { status: 404 }
      );
    }

    const workspaceId = existing.workspaceId;

    const result = await withBusinessWorkspaceLock(
      workspaceId,
      async (tx) => {
        const project = await tx.businessProject.findFirst({
          where: { id, workspaceId },
          select: { id: true, workspaceId: true },
        });

        if (!project) {
          return { status: "not_found" as const };
        }

        const access = await getBusinessWorkspaceAccessInTransaction(
          tx,
          user.id,
          workspaceId
        );

        if (!access) {
          return { status: "not_found" as const };
        }

        if (!access.canManageProjects) {
          return { status: "forbidden" as const };
        }

        const updated = await tx.businessProject.update({
          where: { id },
          data: parsed.data,
          include: { tasks: true },
        });

        return { status: "updated" as const, project: updated };
      }
    );

    if (!result.locked || result.value.status === "not_found") {
      return NextResponse.json(
        { error: "Project not found." },
        { status: 404 }
      );
    }

    if (result.value.status === "forbidden") {
      return NextResponse.json(
        { error: "You do not have permission to update this project." },
        { status: 403 }
      );
    }

    return NextResponse.json({ project: result.value.project });
  } catch {
    return NextResponse.json(
      { error: "Unable to update project." },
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

    const existing = await prisma.businessProject.findFirst({
      where: { id },
      select: { id: true, workspaceId: true },
    });

    if (!existing) {
      return NextResponse.json(
        { error: "Project not found." },
        { status: 404 }
      );
    }

    const workspaceId = existing.workspaceId;

    const result = await withBusinessWorkspaceLock(
      workspaceId,
      async (tx) => {
        const project = await tx.businessProject.findFirst({
          where: { id, workspaceId },
          select: { id: true },
        });

        if (!project) {
          return { status: "not_found" as const };
        }

        const access = await getBusinessWorkspaceAccessInTransaction(
          tx,
          user.id,
          workspaceId
        );

        if (!access) {
          return { status: "not_found" as const };
        }

        if (!access.canManageProjects) {
          return { status: "forbidden" as const };
        }

        await tx.businessProject.delete({ where: { id } });

        return { status: "deleted" as const };
      }
    );

    if (!result.locked || result.value.status === "not_found") {
      return NextResponse.json(
        { error: "Project not found." },
        { status: 404 }
      );
    }

    if (result.value.status === "forbidden") {
      return NextResponse.json(
        { error: "You do not have permission to delete this project." },
        { status: 403 }
      );
    }

    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json(
      { error: "Unable to delete project." },
      { status: 500 }
    );
  }
}