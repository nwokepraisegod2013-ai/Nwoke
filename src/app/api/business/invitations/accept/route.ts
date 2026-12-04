import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { currentUser } from "@clerk/nextjs/server";
import { getAppUser } from "@/lib/current-user";
import { prisma } from "@/lib/prisma";

export async function POST(req: Request) {
  try {
    const user = await getAppUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const clerkUser = await currentUser();
    const verifiedEmails =
      clerkUser?.emailAddresses
        .filter((entry) => entry.verification?.status === "verified")
        .map((entry) => entry.emailAddress.toLowerCase()) ?? [];

    if (verifiedEmails.length === 0) {
      return NextResponse.json(
        {
          error:
            "Verify an email address on your account before accepting a workspace invitation.",
        },
        { status: 403 }
      );
    }

    const body = await req.json().catch(() => null);
    const token = typeof body?.token === "string" ? body.token.trim() : "";

    if (!/^[a-f0-9]{64}$/i.test(token)) {
      return NextResponse.json(
        { error: "This invitation link is invalid or expired." },
        { status: 400 }
      );
    }

    const tokenHash = createHash("sha256").update(token).digest("hex");
    const now = new Date();

    const result = await prisma.$transaction(async (tx) => {
      const invitation = await tx.businessWorkspaceInvitation.findUnique({
        where: { tokenHash },
        select: {
          id: true,
          email: true,
          role: true,
          workspaceId: true,
          expiresAt: true,
          acceptedAt: true,
          workspace: {
            select: { id: true, name: true, ownerId: true },
          },
        },
      });

      if (
        !invitation ||
        invitation.acceptedAt ||
        invitation.expiresAt <= now ||
        !verifiedEmails.includes(invitation.email.toLowerCase())
      ) {
        return {
          error:
            "This invitation link is invalid, expired, or belongs to another email address.",
        };
      }

      if (invitation.workspace.ownerId === user.id) {
        return { error: "The workspace owner already has access." };
      }

      const existing = await tx.businessWorkspaceMember.findUnique({
        where: {
          workspaceId_userId: {
            workspaceId: invitation.workspaceId,
            userId: user.id,
          },
        },
        select: { id: true },
      });

      if (existing) {
        return { error: "You are already a member of this workspace." };
      }

      const claimed = await tx.businessWorkspaceInvitation.updateMany({
        where: {
          id: invitation.id,
          acceptedAt: null,
          expiresAt: { gt: now },
        },
        data: { acceptedAt: now },
      });

      if (claimed.count !== 1) {
        return {
          error: "This invitation has already been used or expired.",
        };
      }

      await tx.businessWorkspaceMember.create({
        data: {
          workspaceId: invitation.workspaceId,
          userId: user.id,
          role: invitation.role,
        },
      });

      return {
        workspace: invitation.workspace,
        role: invitation.role,
      };
    });

    if ("error" in result) {
      return NextResponse.json({ error: result.error }, { status: 409 });
    }

    return NextResponse.json({
      success: true,
      workspace: result.workspace,
      role: result.role,
    });
  } catch {
    return NextResponse.json(
      { error: "Unable to accept this invitation." },
      { status: 500 }
    );
  }
}