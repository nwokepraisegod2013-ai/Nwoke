import { NextResponse } from "next/server";
import { getAppUser } from "@/lib/current-user";
import { prisma } from "@/lib/prisma";
import {
  getBusinessWorkspaceAccessInTransaction,
  withBusinessWorkspaceLock,
} from "@/lib/business-access";

type RouteContext = { params: Promise<{ id: string }> };

export async function DELETE(_req: Request, context: RouteContext) {
  try {
    const user = await getAppUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await context.params;

    const locator = await prisma.businessWorkspaceInvitation.findUnique({
      where: { id },
      select: { workspaceId: true },
    });

    if (!locator) {
      return NextResponse.json(
        { error: "Pending invitation not found." },
        { status: 404 }
      );
    }

    const result = await withBusinessWorkspaceLock(
      locator.workspaceId,
      async (tx) => {
        const invitation = await tx.businessWorkspaceInvitation.findFirst({
          where: {
            id,
            workspaceId: locator.workspaceId,
            acceptedAt: null,
          },
          select: { id: true },
        });

        if (!invitation) {
          return { kind: "invitation-not-found" as const };
        }

        const access = await getBusinessWorkspaceAccessInTransaction(
          tx,
          user.id,
          locator.workspaceId
        );

        if (!access) {
          return { kind: "workspace-not-found" as const };
        }

        if (!access.canManageMembers) {
          return { kind: "forbidden" as const };
        }

        const cancelled = await tx.businessWorkspaceInvitation.deleteMany({
          where: {
            id: invitation.id,
            workspaceId: locator.workspaceId,
            acceptedAt: null,
          },
        });

        if (cancelled.count !== 1) {
          return { kind: "invitation-not-found" as const };
        }

        return { kind: "cancelled" as const };
      }
    );

    if (!result.locked) {
      return NextResponse.json(
        { error: "Workspace not found." },
        { status: 404 }
      );
    }

    switch (result.value.kind) {
      case "invitation-not-found":
        return NextResponse.json(
          { error: "Pending invitation not found." },
          { status: 404 }
        );
      case "workspace-not-found":
        return NextResponse.json(
          { error: "Workspace not found." },
          { status: 404 }
        );
      case "forbidden":
        return NextResponse.json(
          { error: "You cannot cancel workspace invitations." },
          { status: 403 }
        );
      case "cancelled":
        return NextResponse.json({ success: true });
    }
  } catch {
    return NextResponse.json(
      { error: "Unable to cancel invitation." },
      { status: 500 }
    );
  }
}