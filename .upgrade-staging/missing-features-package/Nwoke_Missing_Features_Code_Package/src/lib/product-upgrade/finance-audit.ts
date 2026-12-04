import { Prisma } from "@prisma/client";

type AuditInput = {
  ownerId: string;
  workspaceId?: string | null;
  action: string;
  entityType: string;
  entityId: string;
  before?: Prisma.InputJsonValue | null;
  after?: Prisma.InputJsonValue | null;
};

/** Call inside the same Prisma transaction as the mutation being audited. */
export async function writeFinanceAudit(
  tx: Prisma.TransactionClient,
  input: AuditInput
) {
  return tx.financeAuditLog.create({
    data: {
      ownerId: input.ownerId,
      workspaceId: input.workspaceId ?? null,
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId,
      before: input.before ?? Prisma.JsonNull,
      after: input.after ?? Prisma.JsonNull,
    },
  });
}
