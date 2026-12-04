import { BusinessWorkspaceRole } from "@prisma/client";
import { prisma } from "@/lib/prisma";

export type FinanceWorkspaceAccess = {
  workspaceId: string;
  workspaceOwnerId: string;
  role: BusinessWorkspaceRole | "OWNER";
  canViewFinance: boolean;
  canManageFinance: boolean;
};

/**
 * Business finance policy:
 * OWNER and ADMIN can view and manage business finances.
 * MANAGER and MEMBER can view but cannot modify financial records.
 * Non-members have no access.
 */
export async function getFinanceWorkspaceAccess(
  userId: string,
  workspaceId: string
): Promise<FinanceWorkspaceAccess | null> {
  const workspace = await prisma.businessWorkspace.findUnique({
    where: { id: workspaceId },
    select: {
      id: true,
      ownerId: true,
      members: {
        where: { userId },
        select: { role: true },
        take: 1,
      },
    },
  });

  if (!workspace) {
    return null;
  }

  const isOwner = workspace.ownerId === userId;
  const membershipRole = workspace.members[0]?.role;

  if (!isOwner && !membershipRole) {
    return null;
  }

  const role = isOwner ? "OWNER" : membershipRole!;

  return {
    workspaceId: workspace.id,
    workspaceOwnerId: workspace.ownerId,
    role,
    canViewFinance: true,
    canManageFinance:
      isOwner || role === BusinessWorkspaceRole.ADMIN,
  };
}
