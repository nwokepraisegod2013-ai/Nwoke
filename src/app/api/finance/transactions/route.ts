import { NextResponse } from "next/server";
import {
  FinanceTransactionType,
  Prisma,
} from "@prisma/client";
import { z } from "zod";
import { getAppUser } from "@/lib/current-user";
import { prisma } from "@/lib/prisma";
import { resolveFinanceScope } from "@/lib/finance-scope";
import { withFinanceWriteScope } from "@/lib/finance-write";

const amountSchema = z
  .string()
  .regex(
    /^\d{1,16}(\.\d{1,2})?$/,
    "Enter a valid amount with up to two decimal places."
  )
  .refine((value) => new Prisma.Decimal(value).greaterThan(0), {
    message: "Amount must be greater than zero.",
  });

const transactionSchema = z.object({
  type: z.nativeEnum(FinanceTransactionType),
  amount: amountSchema,
  currency: z
    .string()
    .trim()
    .regex(/^[A-Za-z]{3}$/)
    .transform((value) => value.toUpperCase())
    .default("NGN"),
  description: z.string().trim().min(1).max(300),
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
  workspaceId: z.string().cuid().nullable().optional(),
  noteId: z.string().cuid().nullable().optional(),
});

function errorResponse(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status });
}

export async function GET(req: Request) {
  try {
    const user = await getAppUser();

    if (!user) {
      return errorResponse("Unauthorized", 401);
    }

    const url = new URL(req.url);
    const type = url.searchParams.get("type");
    const accountId = url.searchParams.get("accountId");
    const categoryId = url.searchParams.get("categoryId");
    const workspaceId = url.searchParams.get("workspaceId");
    const from = url.searchParams.get("from");
    const to = url.searchParams.get("to");
    const search = (url.searchParams.get("search") || "").trim();

    const page = Math.max(1, Number(url.searchParams.get("page") || 1));
    const limit = Math.min(
      100,
      Math.max(1, Number(url.searchParams.get("limit") || 25))
    );

    if (!Number.isSafeInteger(page) || !Number.isSafeInteger(limit)) {
      return errorResponse("Invalid pagination parameters.");
    }

    if (search.length > 120) {
      return errorResponse("Search text must not exceed 120 characters.");
    }

    if (
      type &&
      !Object.values(FinanceTransactionType).includes(
        type as FinanceTransactionType
      )
    ) {
      return errorResponse("Invalid transaction type.");
    }

    if (workspaceId && !z.string().cuid().safeParse(workspaceId).success) {
      return errorResponse("Invalid workspace identifier.");
    }

    const scope = await resolveFinanceScope(user.id, workspaceId);

    if (!scope) {
      return errorResponse("Workspace not found or access denied.", 404);
    }

    const parseDateFilter = (value: string | null) => {
      if (!value) return null;

      if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
        const date = new Date(`${value}T00:00:00.000Z`);

        if (
          Number.isNaN(date.getTime()) ||
          date.toISOString().slice(0, 10) !== value
        ) {
          return null;
        }

        return { date, dateOnly: true };
      }

      const isIsoTimestamp =
        /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,9})?)?(?:Z|[+-]\d{2}:\d{2})$/i.test(
          value
        );

      if (!isIsoTimestamp) return null;

      const calendarDate = value.slice(0, 10);
      const calendarDateCheck = new Date(
        `${calendarDate}T00:00:00.000Z`
      );

      if (
        Number.isNaN(calendarDateCheck.getTime()) ||
        calendarDateCheck.toISOString().slice(0, 10) !== calendarDate
      ) {
        return null;
      }

      const date = new Date(value);

      if (Number.isNaN(date.getTime())) return null;

      return { date, dateOnly: false };
    };

    const fromFilter = parseDateFilter(from);
    const toFilter = parseDateFilter(to);

    if (from && !fromFilter) {
      return errorResponse("Invalid start date.");
    }

    if (to && !toFilter) {
      return errorResponse("Invalid end date.");
    }

    const startDate = fromFilter?.date ?? null;
    const endDate = toFilter?.date ?? null;
    const endIsDateOnly = toFilter?.dateOnly ?? false;

    const endExclusive = endDate ? new Date(endDate) : null;

    if (endExclusive && endIsDateOnly) {
      endExclusive.setUTCDate(endExclusive.getUTCDate() + 1);
    }

    if (
      startDate &&
      endDate &&
      (endIsDateOnly
        ? startDate >= endExclusive!
        : startDate > endDate)
    ) {
      return errorResponse("The start date must not be after the end date.");
    }

    const occurredAt: Prisma.DateTimeFilter = {};

    if (startDate) occurredAt.gte = startDate;

    if (endDate) {
      if (endIsDateOnly) {
        occurredAt.lt = endExclusive!;
      } else {
        occurredAt.lte = endDate;
      }
    }

    const where: Prisma.FinanceTransactionWhereInput = {
      ownerId: scope.ownerId,
      workspaceId: scope.workspaceId,
      ...(type ? { type: type as FinanceTransactionType } : {}),
      ...(accountId ? { accountId } : {}),
      ...(categoryId ? { categoryId } : {}),
      ...(search
        ? {
            OR: [
              { description: { contains: search, mode: "insensitive" } },
              { reference: { contains: search, mode: "insensitive" } },
              {
                account: {
                  is: {
                    name: { contains: search, mode: "insensitive" },
                  },
                },
              },
              {
                category: {
                  is: {
                    name: { contains: search, mode: "insensitive" },
                  },
                },
              },
              {
                workspace: {
                  is: {
                    name: { contains: search, mode: "insensitive" },
                  },
                },
              },
            ],
          }
        : {}),
      ...(startDate || endDate ? { occurredAt } : {}),
    };

    const [transactions, total] = await Promise.all([
      prisma.financeTransaction.findMany({
        where,
        orderBy: [{ occurredAt: "desc" }, { createdAt: "desc" }],
        skip: (page - 1) * limit,
        take: limit,
        include: {
          account: { select: { id: true, name: true, type: true } },
          category: {
            select: { id: true, name: true, color: true, type: true },
          },
          workspace: { select: { id: true, name: true } },
          note: { select: { id: true, title: true } },
        },
      }),
      prisma.financeTransaction.count({ where }),
    ]);

    return NextResponse.json({
      transactions,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch {
    return errorResponse("Unable to retrieve transactions.", 500);
  }
}

export async function POST(req: Request) {
  try {
    const user = await getAppUser();

    if (!user) {
      return errorResponse("Unauthorized", 401);
    }

    const body = await req.json().catch(() => null);
    const parsed = transactionSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        {
          error: "Invalid transaction details.",
          details: parsed.error.flatten(),
        },
        { status: 400 }
      );
    }

    const data = parsed.data;

    const result = await withFinanceWriteScope(
      user.id,
      data.workspaceId ?? null,
      async (tx, scope) => {
        if (scope.workspaceId && data.noteId) {
          return {
            kind: "error" as const,
            error: "Business transactions cannot currently be linked to personal notes. Workspace-linked notes are not yet supported.",
            status: 400,
          };
        }

        if (data.categoryId) {
          const category = await tx.financeCategory.findFirst({
            where: {
              id: data.categoryId,
              ownerId: scope.ownerId,
              workspaceId: scope.workspaceId,
            },
            select: { id: true, type: true },
          });

          if (!category) {
            return {
              kind: "error" as const,
              error: "The selected category does not exist in this finance scope.",
              status: 400,
            };
          }

          if (category.type !== data.type) {
            return {
              kind: "error" as const,
              error: "The category type must match the transaction type.",
              status: 400,
            };
          }
        }

        if (data.noteId) {
          const note = await tx.note.findFirst({
            where: {
              id: data.noteId,
              ownerId: user.id,
              isDeleted: false,
            },
            select: { id: true },
          });

          if (!note) {
            return {
              kind: "error" as const,
              error: "The selected note does not exist or is unavailable.",
              status: 400,
            };
          }
        }

        if (data.accountId) {
          const lockedAccounts = await tx.$queryRaw<Array<{ id: string }>>`
            SELECT "id"
            FROM "FinanceAccount"
            WHERE "id" = ${data.accountId}
            FOR UPDATE
          `;

          if (lockedAccounts.length === 0) {
            return {
              kind: "error" as const,
              error: "The selected account does not exist in this finance scope or is unavailable.",
              status: 400,
            };
          }

          const account = await tx.financeAccount.findFirst({
            where: {
              id: data.accountId,
              ownerId: scope.ownerId,
              workspaceId: scope.workspaceId,
              isArchived: false,
            },
            select: { id: true, currency: true },
          });

          if (!account) {
            return {
              kind: "error" as const,
              error: "The selected account does not exist in this finance scope or is unavailable.",
              status: 400,
            };
          }

          if (account.currency !== data.currency) {
            return {
              kind: "error" as const,
              error: "Transaction currency must match the selected account currency.",
              status: 400,
            };
          }
        }

        const transaction = await tx.financeTransaction.create({
          data: {
            ownerId: scope.ownerId,
            type: data.type,
            amount: new Prisma.Decimal(data.amount),
            currency: data.currency,
            description: data.description,
            reference: data.reference || null,
            occurredAt: data.occurredAt,
            attachmentUrl: data.attachmentUrl || null,
            accountId: data.accountId || null,
            categoryId: data.categoryId || null,
            workspaceId: scope.workspaceId,
            noteId: data.noteId || null,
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
      }
    );

    if (result.status === "not-found") {
      return errorResponse("Workspace not found or access denied.", 404);
    }

    if (result.status === "forbidden") {
      return errorResponse(
        "You have permission to view this workspace's finances but cannot create transactions.",
        403
      );
    }

    if (result.value.kind === "error") {
      return errorResponse(result.value.error, result.value.status);
    }

    return NextResponse.json(
      { transaction: result.value.transaction },
      { status: 201 }
    );
  } catch {
    return errorResponse("Unable to create transaction.", 500);
  }
}
