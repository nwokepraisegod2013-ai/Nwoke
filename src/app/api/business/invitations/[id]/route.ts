import { NextResponse } from "next/server";
import { getAppUser } from "@/lib/current-user";
import { prisma } from "@/lib/prisma";
import { getBusinessWorkspaceAccess } from "@/lib/business-access";

type RouteContext = { params: Promise<{ id: string }> };

export async function DELETE(_req: Request, context: RouteContext) {
  try {
    const user = await getAppUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await context.params;

    const invitation = await prisma.businessWorkspaceInvitation.findUnique({
      where: { id },
      select: {
        id: true,
        workspaceId: true,
        acceptedAt: true,
      },
    });

    if (!invitation || invitation.acceptedAt) {
      return NextResponse.json({ error: "Pending invitation not found." }, { status: 404 });
    }

    const access = await getBusinessWorkspaceAccess(user.id, invitation.workspaceId);

    if (!access) {
      return NextResponse.json({ error: "Workspace not found." }, { status: 404 });
    }

    if (!access.canManageMembers) {
      return NextResponse.json({ error: "You cannot cancel workspace invitations." }, { status: 403 });
    }

    const cancelled = await prisma.businessWorkspaceInvitation.deleteMany({
      where: {
        id,
        acceptedAt: null,
      },
    });

    if (cancelled.count !== 1) {
      return NextResponse.json({ error: "Pending invitation not found." }, { status: 404 });
    }

    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json({ error: "Unable to cancel invitation." }, { status: 500 });
  }
}