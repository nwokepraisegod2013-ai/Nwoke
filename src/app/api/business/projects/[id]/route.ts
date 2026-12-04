import { NextResponse } from "next/server";
import { z } from "zod";
import { getAppUser } from "@/lib/current-user";
import { prisma } from "@/lib/prisma";
import { getBusinessWorkspaceAccess } from "@/lib/business-access";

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
    const existing = await prisma.businessProject.findFirst({
      where: { id },
      select: { id: true, workspaceId: true },
    });

    if (!existing) {
      return NextResponse.json({ error: "Project not found." }, { status: 404 });
    }

    const access = await getBusinessWorkspaceAccess(user.id, existing.workspaceId);

    if (!access) {
      return NextResponse.json({ error: "Project not found." }, { status: 404 });
    }

    if (!access.canManageProjects) {
      return NextResponse.json(
        { error: "You do not have permission to update this project." },
        { status: 403 }
      );
    }

    const body = await req.json().catch(() => null);
    const parsed = schema.safeParse(body);

    if (!parsed.success || Object.keys(parsed.data || {}).length === 0) {
      return NextResponse.json(
        { error: "Provide a valid project name or status." },
        { status: 400 }
      );
    }

    const project = await prisma.businessProject.update({
      where: { id },
      data: parsed.data,
      include: { tasks: true },
    });

    return NextResponse.json({ project });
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
      return NextResponse.json({ error: "Project not found." }, { status: 404 });
    }

    const access = await getBusinessWorkspaceAccess(user.id, existing.workspaceId);

    if (!access) {
      return NextResponse.json({ error: "Project not found." }, { status: 404 });
    }

    if (!access.canManageProjects) {
      return NextResponse.json(
        { error: "You do not have permission to delete this project." },
        { status: 403 }
      );
    }

    await prisma.businessProject.delete({ where: { id } });

    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json(
      { error: "Unable to delete project." },
      { status: 500 }
    );
  }
}