import { createHash, randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { BusinessWorkspaceRole } from "@prisma/client";
import { z } from "zod";
import { getAppUser } from "@/lib/current-user";
import { prisma } from "@/lib/prisma";
import {
  canAssignWorkspaceRole,
  getBusinessWorkspaceAccess,
  getBusinessWorkspaceAccessInTransaction,
  withBusinessWorkspaceLock,
} from "@/lib/business-access";

const inviteSchema = z.object({
  workspaceId: z.string().min(1),
  email: z.string().trim().email().max(254),
  role: z.nativeEnum(BusinessWorkspaceRole),
});

export async function GET(req: Request) {
  try {
    const user = await getAppUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const workspaceId = new URL(req.url).searchParams.get("workspaceId");
    if (!workspaceId) {
      return NextResponse.json(
        { error: "Workspace ID is required." },
        { status: 400 }
      );
    }

    const access = await getBusinessWorkspaceAccess(user.id, workspaceId);
    if (!access) {
      return NextResponse.json(
        { error: "Workspace not found." },
        { status: 404 }
      );
    }

    if (!access.canManageMembers) {
      return NextResponse.json(
        { error: "You cannot manage this workspace's team." },
        { status: 403 }
      );
    }

    const [workspace, members, invitations] = await Promise.all([
      prisma.businessWorkspace.findUnique({
        where: { id: workspaceId },
        select: {
          id: true,
          name: true,
          owner: {
            select: { id: true, name: true, email: true, imageUrl: true },
          },
        },
      }),
      prisma.businessWorkspaceMember.findMany({
        where: { workspaceId },
        select: {
          id: true,
          role: true,
          createdAt: true,
          user: {
            select: { id: true, name: true, email: true, imageUrl: true },
          },
        },
        orderBy: { createdAt: "asc" },
      }),
      prisma.businessWorkspaceInvitation.findMany({
        where: {
          workspaceId,
          acceptedAt: null,
          expiresAt: { gt: new Date() },
        },
        select: {
          id: true,
          email: true,
          role: true,
          expiresAt: true,
          createdAt: true,
          invitedBy: { select: { name: true, email: true } },
        },
        orderBy: { createdAt: "desc" },
      }),
    ]);

    return NextResponse.json({ workspace, members, invitations });
  } catch {
    return NextResponse.json(
      { error: "Unable to retrieve workspace team." },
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
    const parsed = inviteSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Enter a valid invitation email, workspace, and role." },
        { status: 400 }
      );
    }

    const { workspaceId, role } = parsed.data;
    const email = parsed.data.email.toLowerCase();

    const configuredAppUrl = process.env.NEXT_PUBLIC_APP_URL;
    let appOrigin: string;

    try {
      if (!configuredAppUrl) {
        throw new Error("Application URL is not configured.");
      }

      const appUrl = new URL(configuredAppUrl);

      if (
        !["https:", "http:"].includes(appUrl.protocol) ||
        appUrl.username ||
        appUrl.password ||
        appUrl.search ||
        appUrl.hash ||
        (process.env.NODE_ENV === "production" &&
          appUrl.protocol !== "https:")
      ) {
        throw new Error("Application URL is not valid.");
      }

      appOrigin = appUrl.origin;
    } catch {
      return NextResponse.json(
        { error: "Workspace invitations are not configured correctly." },
        { status: 500 }
      );
    }

    const token = randomBytes(32).toString("hex");
    const tokenHash = createHash("sha256").update(token).digest("hex");
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

    const result = await withBusinessWorkspaceLock(
      workspaceId,
      async (tx) => {
        const access = await getBusinessWorkspaceAccessInTransaction(
          tx,
          user.id,
          workspaceId
        );

        if (!access) {
          return { kind: "not-found" as const };
        }

        if (!access.canManageMembers) {
          return { kind: "forbidden" as const };
        }

        if (!canAssignWorkspaceRole(access.role, role)) {
          return { kind: "invalid-role" as const };
        }

        const workspace = await tx.businessWorkspace.findUnique({
          where: { id: workspaceId },
          select: {
            id: true,
            name: true,
            owner: { select: { email: true } },
          },
        });

        if (!workspace) {
          return { kind: "not-found" as const };
        }

        if (workspace.owner.email?.toLowerCase() === email) {
          return { kind: "owner-conflict" as const };
        }

        const existingUser = await tx.user.findFirst({
          where: { email: { equals: email, mode: "insensitive" } },
          select: { id: true },
        });

        if (existingUser) {
          const existingMembership =
            await tx.businessWorkspaceMember.findUnique({
              where: {
                workspaceId_userId: {
                  workspaceId,
                  userId: existingUser.id,
                },
              },
              select: { id: true },
            });

          if (existingMembership) {
            return { kind: "member-conflict" as const };
          }
        }

        await tx.businessWorkspaceInvitation.deleteMany({
          where: {
            workspaceId,
            email,
            acceptedAt: null,
          },
        });

        await tx.businessWorkspaceInvitation.create({
          data: {
            workspaceId,
            email,
            role,
            tokenHash,
            invitedById: user.id,
            expiresAt,
          },
        });

        return {
          kind: "created" as const,
          workspaceName: workspace.name,
        };
      }
    );

    if (!result.locked || result.value.kind === "not-found") {
      return NextResponse.json(
        { error: "Workspace not found." },
        { status: 404 }
      );
    }

    if (result.value.kind === "forbidden") {
      return NextResponse.json(
        { error: "You cannot invite members to this workspace." },
        { status: 403 }
      );
    }

    if (result.value.kind === "invalid-role") {
      return NextResponse.json(
        { error: "You cannot assign that workspace role." },
        { status: 403 }
      );
    }

    if (result.value.kind === "owner-conflict") {
      return NextResponse.json(
        { error: "The workspace owner already has full access." },
        { status: 409 }
      );
    }

    if (result.value.kind === "member-conflict") {
      return NextResponse.json(
        { error: "This user is already a workspace member." },
        { status: 409 }
      );
    }

    const invitationUrl = new URL("/business/invitations/accept", appOrigin);
    invitationUrl.searchParams.set("token", token);

    return NextResponse.json(
      {
        success: true,
        invitation: {
          email,
          role,
          expiresAt,
          invitationUrl: invitationUrl.toString(),
        },
      },
      { status: 201 }
    );
  } catch {
    return NextResponse.json(
      { error: "Unable to create workspace invitation." },
      { status: 500 }
    );
  }
}