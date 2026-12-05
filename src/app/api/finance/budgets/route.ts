import { NextResponse } from "next/server";
import {
  FinanceCategoryType,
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
  .regex(/^\d{1,16}(\.\d{1,2})?$/, "Enter a valid amount with up to two decimal places.")
  .refine((value) => new Prisma.Decimal(value).greaterThan(0), {
    message: "Budget amount must be greater than zero.",
  });

const budgetSchema = z.object({
  name: z.string().trim().min(2).max(100),
  amount: amountSchema,
  currency: z.string().trim().regex(/^[A-Za-z]{3}$/).transform((v) => v.toUpperCase()).default("NGN"),
  startDate: z.coerce.date(),
  endDate: z.coerce.date(),
  workspaceId: z.string().cuid().nullable().optional(),
  categoryId: z.string().cuid().nullable().optional(),
}).refine((data) => data.endDate >= data.startDate, {
  message: "End date must not be before start date.",
  path: ["endDate"],
});

function errorResponse(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status });
}

export async function GET(req: Request) {
  try {
    const user = await getAppUser();

    if (!user) return errorResponse("Unauthorized", 401);

    const url = new URL(req.url);
    const workspaceId = url.searchParams.get("workspaceId");

    if (workspaceId && !z.string().cuid().safeParse(workspaceId).success) {
      return errorResponse("Invalid workspace identifier.");
    }

    const scope = await resolveFinanceScope(user.id, workspaceId);

    if (!scope) {
      return errorResponse("Workspace not found or access denied.", 404);
    }

    const budgets = await prisma.financeBudget.findMany({
      where: {
        ownerId: scope.ownerId,
        workspaceId: scope.workspaceId,
      },
      orderBy: [{ startDate: "desc" }, { createdAt: "desc" }],
      take: 100,
      include: {
        category: { select: { id: true, name: true, color: true } },
        workspace: { select: { id: true, name: true } },
      },
    });

    const results = await Promise.all(
      budgets.map(async (budget) => {
        const actual = await prisma.financeTransaction.aggregate({
          where: {
            ownerId: scope.ownerId,
            workspaceId: scope.workspaceId,
            type: FinanceTransactionType.EXPENSE,
            currency: budget.currency,
            occurredAt: {
              gte: budget.startDate,
              lt: new Date(
                Date.UTC(
                  budget.endDate.getUTCFullYear(),
                  budget.endDate.getUTCMonth(),
                  budget.endDate.getUTCDate() + 1
                )
              ),
            },
            ...(budget.categoryId ? { categoryId: budget.categoryId } : {}),
          },
          _sum: { amount: true },
        });

        const spent = actual._sum.amount ?? new Prisma.Decimal(0);
        const remaining = new Prisma.Decimal(budget.amount).minus(spent);
        const percentage = spent.dividedBy(budget.amount).times(100);

        return {
          ...budget,
          amount: budget.amount.toFixed(2),
          spent: spent.toFixed(2),
          remaining: remaining.toFixed(2),
          utilizationPercentage: percentage.toDecimalPlaces(2).toFixed(2),
          isOverBudget: spent.greaterThan(budget.amount),
        };
      })
    );

    return NextResponse.json({ budgets: results });
  } catch {
    return errorResponse("Unable to retrieve budgets.", 500);
  }
}

export async function POST(req: Request) {
  try {
    const user = await getAppUser();

    if (!user) return errorResponse("Unauthorized", 401);

    const body = await req.json().catch(() => null);
    const parsed = budgetSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid budget details.", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const data = parsed.data;

    const result = await withFinanceWriteScope(
      user.id,
      data.workspaceId ?? null,
      async (tx, scope) => {
        if (data.categoryId) {
          const category = await tx.financeCategory.findFirst({
            where: {
              id: data.categoryId,
              ownerId: scope.ownerId,
              workspaceId: scope.workspaceId,
              type: FinanceCategoryType.EXPENSE,
            },
            select: { id: true },
          });

          if (!category) {
            return { kind: "invalid-category" as const };
          }
        }

        const budget = await tx.financeBudget.create({
          data: {
            ownerId: scope.ownerId,
            workspaceId: scope.workspaceId,
            name: data.name,
            amount: new Prisma.Decimal(data.amount),
            currency: data.currency,
            startDate: data.startDate,
            endDate: data.endDate,
            categoryId: data.categoryId || null,
          },
          include: {
            category: { select: { id: true, name: true, color: true } },
            workspace: { select: { id: true, name: true } },
          },
        });

        return { kind: "created" as const, budget };
      }
    );

    if (result.status === "not-found") {
      return errorResponse("Workspace not found or access denied.", 404);
    }

    if (result.status === "forbidden") {
      return errorResponse(
        "You can view this workspace's finances but cannot create budgets.",
        403
      );
    }

    if (result.value.kind === "invalid-category") {
      return errorResponse(
        "The selected expense category does not exist in this finance scope.",
        400
      );
    }

    const budget = result.value.budget;

    return NextResponse.json({
      budget: {
        ...budget,
        amount: budget.amount.toFixed(2),
        spent: "0.00",
        remaining: budget.amount.toFixed(2),
        utilizationPercentage: "0.00",
        isOverBudget: false,
      },
    }, { status: 201 });
  } catch {
    return errorResponse("Unable to create budget.", 500);
  }
}
