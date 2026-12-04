import { NextResponse } from "next/server";
import { BusinessWorkspaceRole } from "@prisma/client";
import { z } from "zod";
import { getAppUser } from "@/lib/current-user";
import { prisma } from "@/lib/prisma";
import {
  canAssignWorkspaceRole,
  canManageWorkspaceMember,
  getBusinessWorkspaceAccess,
} from "@/lib/business-access";

type RouteContext = { params: Promise<{ id: string }> };

const updateSchema = z.object({
  role: z.nativeEnum(BusinessWorkspaceRole),
});

export async function PATCH(req: Request, context: RouteContext) {
  try {
    const user = await getAppUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await context.params;
    const body = await req.json().catch(() => null);
    const parsed = updateSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json({ error: "Choose a valid workspace role." }, { status: 400 });
    }

    const member = await prisma.businessWorkspaceMember.findUnique({
      where: { id },
      select: { id: true, workspaceId: true, userId: true, role: true },
    });

    if (!member) {
      return NextResponse.json({ error: "Workspace member not found." }, { status: 404 });
    }

    const access = await getBusinessWorkspaceAccess(user.id, member.workspaceId);
    if (!access) {
      return NextResponse.json({ error: "Workspace not found." }, { status: 404 });
    }

    if (!access.canManageMembers || member.userId === user.id) {
      return NextResponse.json({ error: "You cannot change this member's role." }, { status: 403 });
    }

    if (!canManageWorkspaceMember(access.role, member.role)) {
      return NextResponse.json({ error: "You cannot manage a member with that role." }, { status: 403 });
    }

    if (!canAssignWorkspaceRole(access.role, parsed.data.role)) {
      return NextResponse.json({ error: "You cannot assign that workspace role." }, { status: 403 });
    }

    const updated = await prisma.businessWorkspaceMember.update({
      where: { id },
      data: { role: parsed.data.role },
      select: {
        id: true,
        role: true,
        user: { select: { id: true, name: true, email: true } },
      },
    });

    return NextResponse.json({ member: updated });
  } catch {
    return NextResponse.json({ error: "Unable to update workspace member." }, { status: 500 });
  }
}

export async function DELETE(_req: Request, context: RouteContext) {
  try {
    const user = await getAppUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await context.params;
    const member = await prisma.businessWorkspaceMember.findUnique({
      where: { id },
      select: { id: true, workspaceId: true, userId: true, role: true },
    });

    if (!member) {
      return NextResponse.json({ error: "Workspace member not found." }, { status: 404 });
    }

    const access = await getBusinessWorkspaceAccess(user.id, member.workspaceId);
    if (!access) {
      return NextResponse.json({ error: "Workspace not found." }, { status: 404 });
    }

    if (!access.canManageMembers || member.userId === user.id) {
      return NextResponse.json({ error: "You cannot remove this workspace member." }, { status: 403 });
    }

    if (!canManageWorkspaceMember(access.role, member.role)) {
      return NextResponse.json({ error: "You cannot remove a member with that role." }, { status: 403 });
    }

    await prisma.businessWorkspaceMember.delete({ where: { id } });

    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json({ error: "Unable to remove workspace member." }, { status: 500 });
  }
}