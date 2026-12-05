import { Prisma } from "@prisma/client";
import { getFinanceWorkspaceAccessInTransaction, getFinanceWorkspaceAccess } from "@/lib/finance-access";

export type ResolvedFinanceScope = {
  ownerId: string;
  workspaceId: string | null;
  canManage: boolean;
};

/**
 * Resolves a finance boundary using the supplied transaction.
 * Personal records remain scoped to the current user.
 */
export async function resolveFinanceScopeInTransaction(
  tx: Prisma.TransactionClient,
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

  const access = await getFinanceWorkspaceAccessInTransaction(
    tx,
    userId,
    workspaceId
  );

  if (!access || !access.canViewFinance) return null;

  return {
    ownerId: access.workspaceOwnerId,
    workspaceId: access.workspaceId,
    canManage: access.canManageFinance,
  };
}

/**
 * Read-only compatibility wrapper for existing callers.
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

  if (!access || !access.canViewFinance) return null;

  return {
    ownerId: access.workspaceOwnerId,
    workspaceId: access.workspaceId,
    canManage: access.canManageFinance,
  };
}
