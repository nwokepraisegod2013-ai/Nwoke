import { getFinanceWorkspaceAccess } from "@/lib/finance-access";

export type ResolvedFinanceScope = {
  ownerId: string;
  workspaceId: string | null;
  canManage: boolean;
};

/**
 * Resolves the exact personal or business finance boundary.
 *
 * Personal records:
 *   ownerId = current user
 *   workspaceId = null
 *
 * Business records:
 *   ownerId = business workspace owner
 *   workspaceId = authorized workspace
 *
 * Workspace members may view finances, but only owners and admins
 * may create, update, or delete financial records.
 */
export async function resolveFinanceScope(
  userId: string,
  workspaceId?: string | null
): Promise<ResolvedFinanceScope | null> {
  if (!workspaceId) {
    return {
      ownerId: userId,
      workspaceId: null,
      canManage: true,
    };
  }

  const access = await getFinanceWorkspaceAccess(userId, workspaceId);

  if (!access || !access.canViewFinance) {
    return null;
  }

  return {
    ownerId: access.workspaceOwnerId,
    workspaceId: access.workspaceId,
    canManage: access.canManageFinance,
  };
}