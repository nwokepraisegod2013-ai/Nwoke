import { BusinessWorkspaceRole, Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";

export type FinanceWorkspaceAccess = {
  workspaceId: string;
  workspaceOwnerId: string;
  role: BusinessWorkspaceRole | "OWNER";
  canViewFinance: boolean;
  canManageFinance: boolean;
};

type FinanceWorkspaceRecord = {
  id: string;
  ownerId: string;
  members: Array<{ role: BusinessWorkspaceRole }>;
};

export function buildFinanceWorkspaceAccess(
  workspace: FinanceWorkspaceRecord | null,
  userId: string
): FinanceWorkspaceAccess | null {
  if (!workspace) return null;

  const isOwner = workspace.ownerId === userId;
  const membershipRole = workspace.members[0]?.role;

  if (!isOwner && !membershipRole) return null;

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

/**
 * Reads finance permissions using the caller's active transaction.
 * Use this when authorization must be revalidated under a workspace lock.
 */
export async function getFinanceWorkspaceAccessInTransaction(
  tx: Prisma.TransactionClient,
  userId: string,
  workspaceId: string
): Promise<FinanceWorkspaceAccess | null> {
  const workspace = await tx.businessWorkspace.findUnique({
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

  return buildFinanceWorkspaceAccess(workspace, userId);
}

/**
 * Read-only compatibility wrapper for existing callers.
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

  return buildFinanceWorkspaceAccess(workspace, userId);
}
