import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { withBusinessWorkspaceLock } from "@/lib/business-access";
import {
  resolveFinanceScopeInTransaction,
  type ResolvedFinanceScope,
} from "@/lib/finance-scope";

export type FinanceWriteResult<T> =
  | { status: "ok"; scope: ResolvedFinanceScope; value: T }
  | { status: "not-found" }
  | { status: "forbidden" };

/**
 * Runs a finance mutation in one transaction.
 *
 * Business writes acquire the parent workspace row lock before checking
 * membership or touching finance records. Personal writes use a transaction
 * without a workspace lock because their workspaceId is null.
 */
export async function withFinanceWriteScope<T>(
  userId: string,
  workspaceId: string | null,
  operation: (
    tx: Prisma.TransactionClient,
    scope: ResolvedFinanceScope
  ) => Promise<T>
): Promise<FinanceWriteResult<T>> {
  const execute = async (
    tx: Prisma.TransactionClient
  ): Promise<FinanceWriteResult<T>> => {
    const scope = await resolveFinanceScopeInTransaction(
      tx,
      userId,
      workspaceId
    );

    if (!scope) return { status: "not-found" };
    if (!scope.canManage) return { status: "forbidden" };

    const value = await operation(tx, scope);
    return { status: "ok", scope, value };
  };

  if (!workspaceId) {
    return prisma.$transaction(execute);
  }

  const result = await withBusinessWorkspaceLock(workspaceId, execute);

  if (!result.locked) return { status: "not-found" };

  return result.value;
}
