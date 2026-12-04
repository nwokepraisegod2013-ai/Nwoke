import { NextResponse } from "next/server";
import { FinanceTransactionType, Prisma } from "@prisma/client";
import { z } from "zod";
import { getAppUser } from "@/lib/current-user";
import { prisma } from "@/lib/prisma";
import { resolveFinanceScope } from "@/lib/finance-scope";

const amountSchema = z
  .string()
  .regex(/^\d{1,16}(\.\d{1,2})?$/, "Enter a valid amount with up to two decimal places.")
  .refine((value) => new Prisma.Decimal(value).greaterThan(0), {
    message: "Amount must be greater than zero.",
  });

const updateSchema = z.object({
  type: z.nativeEnum(FinanceTransactionType).optional(),
  amount: amountSchema.optional(),
  currency: z
    .string()
    .trim()
    .regex(/^[A-Za-z]{3}$/)
    .transform((value) => value.toUpperCase())
    .optional(),
  description: z.string().trim().min(1).max(300).optional(),
  reference: z.string().trim().max(120).nullable().optional(),
  occurredAt: z.coerce.date().optional(),
  attachmentUrl: z
    .string()
    .url()
    .max(2000)
    .refine((value) => {
      try {
        return new URL(value).protocol === "https:";
      } catch {
        return false;
      }
    })
    .nullable()
    .optional(),
  accountId: z.string().cuid().nullable().optional(),
  categoryId: z.string().cuid().nullable().optional(),
  noteId: z.string().cuid().nullable().optional(),
}).strict();

function errorResponse(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status });
}

type RouteContext = { params: Promise<{ id: string }> };

async function getTransactionScope(userId: string, transactionId: string) {
  const record = await prisma.financeTransaction.findUnique({
    where: { id: transactionId },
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

export async function GET(_req: Request, { params }: RouteContext) {
  try {
    const user = await getAppUser();
    if (!user) return errorResponse("Unauthorized", 401);

    const { id } = await params;
    const access = await getTransactionScope(user.id, id);

    if (!access) return errorResponse("Transaction not found.", 404);

    const transaction = await prisma.financeTransaction.findFirst({
      where: {
        id,
        ownerId: access.scope.ownerId,
        workspaceId: access.scope.workspaceId,
      },
      include: {
        account: { select: { id: true, name: true, type: true } },
        category: {
          select: { id: true, name: true, color: true, type: true },
        },
        workspace: { select: { id: true, name: true } },
        note: { select: { id: true, title: true } },
      },
    });

    if (!transaction) return errorResponse("Transaction not found.", 404);

    return NextResponse.json({ transaction });
  } catch {
    return errorResponse("Unable to retrieve transaction.", 500);
  }
}

export async function PATCH(req: Request, { params }: RouteContext) {
  try {
    const user = await getAppUser();
    if (!user) return errorResponse("Unauthorized", 401);

    const { id } = await params;
    const access = await getTransactionScope(user.id, id);

    if (!access) return errorResponse("Transaction not found.", 404);

    if (!access.scope.canManage) {
      return errorResponse(
        "You can view this workspace's finances but cannot modify its transactions.",
        403
      );
    }

    const existing = await prisma.financeTransaction.findFirst({
      where: {
        id,
        ownerId: access.scope.ownerId,
        workspaceId: access.scope.workspaceId,
      },
    });

    if (!existing) return errorResponse("Transaction not found.", 404);

    const body = await req.json().catch(() => null);
    const parsed = updateSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        {
          error: "Invalid transaction details. Workspace transfers are not supported through this endpoint.",
          details: parsed.error.flatten(),
        },
        { status: 400 }
      );
    }

    const data = parsed.data;

    if (Object.keys(data).length === 0) {
      return errorResponse("Provide at least one field to update.");
    }

    const scope = access.scope;
    const type = data.type ?? existing.type;
    const currency = data.currency ?? existing.currency;
    const accountId =
      data.accountId === undefined ? existing.accountId : data.accountId;
    const categoryId =
      data.categoryId === undefined ? existing.categoryId : data.categoryId;
    const noteId =
      data.noteId === undefined ? existing.noteId : data.noteId;

    if (scope.workspaceId && noteId) {
      return errorResponse(
        "Business transactions cannot be linked to personal notes. Workspace-linked notes are not yet supported."
      );
    }

    if (categoryId) {
      const category = await prisma.financeCategory.findFirst({
        where: {
          id: categoryId,
          ownerId: scope.ownerId,
          workspaceId: scope.workspaceId,
        },
        select: { id: true, type: true },
      });

      if (!category) {
        return errorResponse(
          "The selected category does not exist in this finance scope."
        );
      }

      if (category.type !== type) {
        return errorResponse(
          "The category type must match the transaction type."
        );
      }
    }

    if (noteId) {
      const note = await prisma.note.findFirst({
        where: {
          id: noteId,
          ownerId: user.id,
          isDeleted: false,
        },
        select: { id: true },
      });

      if (!note) {
        return errorResponse(
          "The selected note does not exist or is unavailable."
        );
      }
    }

    const result = await prisma.$transaction(async (tx) => {
      if (accountId) {
        const lockedAccounts = await tx.$queryRaw<Array<{ id: string }>>`
          SELECT "id"
          FROM "FinanceAccount"
          WHERE "id" = ${accountId}
          FOR UPDATE
        `;

        if (lockedAccounts.length === 0) {
          return { kind: "error" as const, error: "The selected account does not exist in this finance scope or is unavailable.", status: 400 };
        }

        const account = await tx.financeAccount.findFirst({
          where: {
            id: accountId,
            ownerId: scope.ownerId,
            workspaceId: scope.workspaceId,
            isArchived: false,
          },
          select: { id: true, currency: true },
        });

        if (!account) {
          return { kind: "error" as const, error: "The selected account does not exist in this finance scope or is unavailable.", status: 400 };
        }

        if (account.currency !== currency) {
          return { kind: "error" as const, error: "Transaction currency must match the selected account currency.", status: 400 };
        }
      }

      const transaction = await tx.financeTransaction.update({
        where: { id: existing.id },
        data: {
          ...(data.type !== undefined ? { type: data.type } : {}),
          ...(data.amount !== undefined
            ? { amount: new Prisma.Decimal(data.amount) }
            : {}),
          ...(data.currency !== undefined ? { currency: data.currency } : {}),
          ...(data.description !== undefined
            ? { description: data.description }
            : {}),
          ...(data.reference !== undefined
            ? { reference: data.reference || null }
            : {}),
          ...(data.occurredAt !== undefined
            ? { occurredAt: data.occurredAt }
            : {}),
          ...(data.attachmentUrl !== undefined
            ? { attachmentUrl: data.attachmentUrl || null }
            : {}),
          ...(data.accountId !== undefined
            ? { accountId: data.accountId }
            : {}),
          ...(data.categoryId !== undefined
            ? { categoryId: data.categoryId }
            : {}),
          ...(data.noteId !== undefined ? { noteId: data.noteId } : {}),
        },
        include: {
          account: { select: { id: true, name: true, type: true } },
          category: {
            select: { id: true, name: true, color: true, type: true },
          },
          workspace: { select: { id: true, name: true } },
          note: { select: { id: true, title: true } },
        },
      });

      return { kind: "success" as const, transaction };
    });

    if (result.kind === "error") {
      return errorResponse(result.error, result.status);
    }

    return NextResponse.json({ transaction: result.transaction });
  } catch {
    return errorResponse("Unable to update transaction.", 500);
  }
}

export async function DELETE(_req: Request, { params }: RouteContext) {
  try {
    const user = await getAppUser();
    if (!user) return errorResponse("Unauthorized", 401);

    const { id } = await params;
    const access = await getTransactionScope(user.id, id);

    if (!access) return errorResponse("Transaction not found.", 404);

    if (!access.scope.canManage) {
      return errorResponse(
        "You can view this workspace's finances but cannot delete its transactions.",
        403
      );
    }

    const existing = await prisma.financeTransaction.findFirst({
      where: {
        id,
        ownerId: access.scope.ownerId,
        workspaceId: access.scope.workspaceId,
      },
      select: { id: true },
    });

    if (!existing) return errorResponse("Transaction not found.", 404);

    await prisma.financeTransaction.delete({
      where: { id: existing.id },
    });

    return NextResponse.json({ success: true });
  } catch {
    return errorResponse("Unable to delete transaction.", 500);
  }
}