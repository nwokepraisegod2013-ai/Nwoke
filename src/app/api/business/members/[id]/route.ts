import { NextResponse } from "next/server";
import { BusinessWorkspaceRole } from "@prisma/client";
import { z } from "zod";
import { getAppUser } from "@/lib/current-user";
import { prisma } from "@/lib/prisma";
import {
  canAssignWorkspaceRole,
  canManageWorkspaceMember,
  getBusinessWorkspaceAccessInTransaction,
  withBusinessWorkspaceLock,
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
      return NextResponse.json(
        { error: "Choose a valid workspace role." },
        { status: 400 }
      );
    }

    const locator = await prisma.businessWorkspaceMember.findUnique({
      where: { id },
      select: { workspaceId: true },
    });

    if (!locator) {
      return NextResponse.json(
        { error: "Workspace member not found." },
        { status: 404 }
      );
    }

    const result = await withBusinessWorkspaceLock(
      locator.workspaceId,
      async (tx) => {
        const member = await tx.businessWorkspaceMember.findFirst({
          where: { id, workspaceId: locator.workspaceId },
          select: { id: true, workspaceId: true, userId: true, role: true },
        });

        if (!member) {
          return { kind: "member-not-found" as const };
        }

        const access = await getBusinessWorkspaceAccessInTransaction(
          tx,
          user.id,
          member.workspaceId
        );

        if (!access) {
          return { kind: "workspace-not-found" as const };
        }

        if (!access.canManageMembers || member.userId === user.id) {
          return { kind: "forbidden" as const };
        }

        if (!canManageWorkspaceMember(access.role, member.role)) {
          return { kind: "target-role-forbidden" as const };
        }

        if (!canAssignWorkspaceRole(access.role, parsed.data.role)) {
          return { kind: "assignment-forbidden" as const };
        }

        const updated = await tx.businessWorkspaceMember.update({
          where: { id: member.id },
          data: { role: parsed.data.role },
          select: {
            id: true,
            role: true,
            user: { select: { id: true, name: true, email: true } },
          },
        });

        return { kind: "updated" as const, member: updated };
      }
    );

    if (!result.locked) {
      return NextResponse.json(
        { error: "Workspace not found." },
        { status: 404 }
      );
    }

    switch (result.value.kind) {
      case "member-not-found":
        return NextResponse.json(
          { error: "Workspace member not found." },
          { status: 404 }
        );
      case "workspace-not-found":
        return NextResponse.json(
          { error: "Workspace not found." },
          { status: 404 }
        );
      case "forbidden":
        return NextResponse.json(
          { error: "You cannot change this member's role." },
          { status: 403 }
        );
      case "target-role-forbidden":
        return NextResponse.json(
          { error: "You cannot manage a member with that role." },
          { status: 403 }
        );
      case "assignment-forbidden":
        return NextResponse.json(
          { error: "You cannot assign that workspace role." },
          { status: 403 }
        );
      case "updated":
        return NextResponse.json({ member: result.value.member });
    }
  } catch {
    return NextResponse.json(
      { error: "Unable to update workspace member." },
      { status: 500 }
    );
  }
}

export async function DELETE(_req: Request, context: RouteContext) {
  try {
    const user = await getAppUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await context.params;

    const locator = await prisma.businessWorkspaceMember.findUnique({
      where: { id },
      select: { workspaceId: true },
    });

    if (!locator) {
      return NextResponse.json(
        { error: "Workspace member not found." },
        { status: 404 }
      );
    }

    const result = await withBusinessWorkspaceLock(
      locator.workspaceId,
      async (tx) => {
        const member = await tx.businessWorkspaceMember.findFirst({
          where: { id, workspaceId: locator.workspaceId },
          select: { id: true, workspaceId: true, userId: true, role: true },
        });

        if (!member) {
          return { kind: "member-not-found" as const };
        }

        const access = await getBusinessWorkspaceAccessInTransaction(
          tx,
          user.id,
          member.workspaceId
        );

        if (!access) {
          return { kind: "workspace-not-found" as const };
        }

        if (!access.canManageMembers || member.userId === user.id) {
          return { kind: "forbidden" as const };
        }

        if (!canManageWorkspaceMember(access.role, member.role)) {
          return { kind: "target-role-forbidden" as const };
        }

        await tx.businessWorkspaceMember.delete({
          where: { id: member.id },
        });

        return { kind: "deleted" as const };
      }
    );

    if (!result.locked) {
      return NextResponse.json(
        { error: "Workspace not found." },
        { status: 404 }
      );
    }

    switch (result.value.kind) {
      case "member-not-found":
        return NextResponse.json(
          { error: "Workspace member not found." },
          { status: 404 }
        );
      case "workspace-not-found":
        return NextResponse.json(
          { error: "Workspace not found." },
          { status: 404 }
        );
      case "forbidden":
        return NextResponse.json(
          { error: "You cannot remove this workspace member." },
          { status: 403 }
        );
      case "target-role-forbidden":
        return NextResponse.json(
          { error: "You cannot remove a member with that role." },
          { status: 403 }
        );
      case "deleted":
        return NextResponse.json({ success: true });
    }
  } catch {
    return NextResponse.json(
      { error: "Unable to remove workspace member." },
      { status: 500 }
    );
  }
}