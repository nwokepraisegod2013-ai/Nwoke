import { NextResponse } from "next/server";
import { z } from "zod";
import { getAppUser } from "@/lib/current-user";
import { prisma } from "@/lib/prisma";
import { resolveFinanceScope } from "@/lib/finance-scope";
import { withFinanceWriteScope } from "@/lib/finance-write";

type RouteContext = { params: Promise<{ id: string }> };

const updateSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  type: z.enum(["CASH", "BANK", "MOBILE_WALLET", "OTHER"]).optional(),
  description: z.string().trim().max(500).nullable().optional(),
  isArchived: z.boolean().optional(),
}).strict().refine((data) => Object.keys(data).length > 0, {
  message: "Provide at least one field to update.",
});

function errorResponse(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status });
}

async function getAccountScope(userId: string, accountId: string) {
  const record = await prisma.financeAccount.findUnique({
    where: { id: accountId },
    select: {
      id: true,
      ownerId: true,
      workspaceId: true,
    },
  });

  if (!record) return null;

  const scope = await resolveFinanceScope(userId, record.workspaceId);

  if (
    !scope ||
    scope.ownerId !== record.ownerId ||
    scope.workspaceId !== record.workspaceId
  ) {
    return null;
  }

  return { record, scope };
}

export async function PATCH(req: Request, { params }: RouteContext) {
  try {
    const user = await getAppUser();
    if (!user) return errorResponse("Unauthorized", 401);

    const { id } = await params;
    const access = await getAccountScope(user.id, id);

    if (!access) return errorResponse("Account not found.", 404);

    const body = await req.json().catch(() => null);
    const parsed = updateSchema.safeParse(body);

    if (!parsed.success) {
      return errorResponse("Invalid account update.");
    }

    const result = await withFinanceWriteScope(
      user.id,
      access.record.workspaceId,
      async (tx, scope) => {
        const lockedAccounts = await tx.$queryRaw<Array<{ id: string }>>`
          SELECT "id"
          FROM "FinanceAccount"
          WHERE "id" = ${access.record.id}
          FOR UPDATE
        `;

        if (lockedAccounts.length === 0) {
          return { kind: "missing" as const };
        }

        const currentAccount = await tx.financeAccount.findFirst({
          where: {
            id: access.record.id,
            ownerId: scope.ownerId,
            workspaceId: scope.workspaceId,
          },
        });

        if (!currentAccount) {
          return { kind: "missing" as const };
        }

        const account = await tx.financeAccount.update({
          where: { id: currentAccount.id },
          data: parsed.data,
        });

        return { kind: "updated" as const, account };
      }
    );

    if (result.status === "not-found") {
      return errorResponse("Account not found.", 404);
    }

    if (result.status === "forbidden") {
      return errorResponse(
        "You can view this workspace's finances but cannot modify its accounts.",
        403
      );
    }

    if (result.value.kind === "missing") {
      return errorResponse("Account not found.", 404);
    }

    const account = result.value.account;

    return NextResponse.json({
      account: {
        ...account,
        openingBalance: account.openingBalance.toFixed(2),
      },
    });
  } catch {
    return errorResponse("Unable to update account.", 500);
  }
}

export async function DELETE(_req: Request, { params }: RouteContext) {
  try {
    const user = await getAppUser();
    if (!user) return errorResponse("Unauthorized", 401);

    const { id } = await params;
    const access = await getAccountScope(user.id, id);

    if (!access) return errorResponse("Account not found.", 404);

    const result = await withFinanceWriteScope(
      user.id,
      access.record.workspaceId,
      async (tx, scope) => {
        const lockedAccounts = await tx.$queryRaw<Array<{ id: string }>>`
          SELECT "id"
          FROM "FinanceAccount"
          WHERE "id" = ${access.record.id}
            AND "ownerId" = ${scope.ownerId}
            AND "workspaceId" IS NOT DISTINCT FROM ${scope.workspaceId}
          FOR UPDATE
        `;

        if (lockedAccounts.length === 0) {
          return { kind: "missing" as const };
        }

        const transactionCount = await tx.financeTransaction.count({
          where: {
            ownerId: scope.ownerId,
            workspaceId: scope.workspaceId,
            accountId: access.record.id,
          },
        });

        if (transactionCount > 0) {
          return { kind: "has-history" as const };
        }

        await tx.financeAccount.delete({
          where: { id: access.record.id },
        });

        return { kind: "deleted" as const };
      }
    );

    if (result.status === "not-found") {
      return errorResponse("Account not found.", 404);
    }

    if (result.status === "forbidden") {
      return errorResponse(
        "You can view this workspace's finances but cannot delete its accounts.",
        403
      );
    }

    if (result.value.kind === "missing") {
      return errorResponse("Account not found.", 404);
    }

    if (result.value.kind === "has-history") {
      return errorResponse(
        "This account has transaction history. Archive it instead of deleting it.",
        409
      );
    }

    return NextResponse.json({ success: true });
  } catch {
    return errorResponse("Unable to delete account.", 500);
  }
}
