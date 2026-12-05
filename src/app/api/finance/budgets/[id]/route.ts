import { NextResponse } from "next/server";
import { FinanceCategoryType, Prisma } from "@prisma/client";
import { z } from "zod";
import { getAppUser } from "@/lib/current-user";
import { prisma } from "@/lib/prisma";
import { withFinanceWriteScope } from "@/lib/finance-write";

type RouteContext = { params: Promise<{ id: string }> };

const amountSchema = z
  .string()
  .regex(/^\d{1,16}(\.\d{1,2})?$/)
  .refine((value) => new Prisma.Decimal(value).greaterThan(0));

const updateSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  amount: amountSchema.optional(),
  currency: z.string().trim().regex(/^[A-Za-z]{3}$/)
    .transform((value) => value.toUpperCase()).optional(),
  startDate: z.coerce.date().optional(),
  endDate: z.coerce.date().optional(),
  categoryId: z.string().cuid().nullable().optional(),
}).strict().refine((data) => Object.keys(data).length > 0, {
  message: "Provide at least one field to update.",
});

function errorResponse(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status });
}

async function getBudgetWorkspaceId(budgetId: string) {
  return prisma.financeBudget.findUnique({
    where: { id: budgetId },
    select: { id: true, workspaceId: true },
  });
}

export async function PATCH(req: Request, { params }: RouteContext) {
  try {
    const user = await getAppUser();
    if (!user) return errorResponse("Unauthorized", 401);

    const { id } = await params;
    const locator = await getBudgetWorkspaceId(id);

    if (!locator) return errorResponse("Budget not found.", 404);

    const body = await req.json().catch(() => null);
    const parsed = updateSchema.safeParse(body);

    if (!parsed.success) {
      return errorResponse("Invalid budget update.");
    }

    const data = parsed.data;

    const result = await withFinanceWriteScope(
      user.id,
      locator.workspaceId,
      async (tx, scope) => {
        const lockedBudgets = await tx.$queryRaw<Array<{ id: string }>>`
          SELECT "id"
          FROM "FinanceBudget"
          WHERE "id" = ${id}
          FOR UPDATE
        `;

        if (lockedBudgets.length === 0) {
          return { kind: "missing" as const };
        }
        const current = await tx.financeBudget.findFirst({
          where: {
            id,
            ownerId: scope.ownerId,
            workspaceId: scope.workspaceId,
          },
          select: {
            id: true,
            startDate: true,
            endDate: true,
          },
        });

        if (!current) {
          return { kind: "missing" as const };
        }

        const startDate = data.startDate ?? current.startDate;
        const endDate = data.endDate ?? current.endDate;

        if (endDate < startDate) {
          return { kind: "invalid-date" as const };
        }

        if (data.categoryId !== undefined && data.categoryId !== null) {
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

        const budget = await tx.financeBudget.update({
          where: { id: current.id },
          data: {
            ...data,
            ...(data.amount !== undefined
              ? { amount: new Prisma.Decimal(data.amount) }
              : {}),
          },
          include: {
            category: { select: { id: true, name: true, color: true } },
            workspace: { select: { id: true, name: true } },
          },
        });

        return { kind: "updated" as const, budget };
      }
    );

    if (result.status === "not-found") {
      return errorResponse("Budget not found.", 404);
    }

    if (result.status === "forbidden") {
      return errorResponse(
        "You can view this workspace's finances but cannot modify its budgets.",
        403
      );
    }

    if (result.value.kind === "missing") {
      return errorResponse("Budget not found.", 404);
    }

    if (result.value.kind === "invalid-date") {
      return errorResponse("End date must not be before start date.");
    }

    if (result.value.kind === "invalid-category") {
      return errorResponse(
        "Invalid expense category for this finance scope."
      );
    }

    const budget = result.value.budget;

    return NextResponse.json({
      budget: {
        ...budget,
        amount: budget.amount.toFixed(2),
      },
    });
  } catch {
    return errorResponse("Unable to update budget.", 500);
  }
}

export async function DELETE(_req: Request, { params }: RouteContext) {
  try {
    const user = await getAppUser();
    if (!user) return errorResponse("Unauthorized", 401);

    const { id } = await params;
    const locator = await getBudgetWorkspaceId(id);

    if (!locator) return errorResponse("Budget not found.", 404);

    const result = await withFinanceWriteScope(
      user.id,
      locator.workspaceId,
      async (tx, scope) => {
        const lockedBudgets = await tx.$queryRaw<Array<{ id: string }>>`
          SELECT "id"
          FROM "FinanceBudget"
          WHERE "id" = ${id}
          FOR UPDATE
        `;

        if (lockedBudgets.length === 0) {
          return { kind: "missing" as const };
        }
        const budget = await tx.financeBudget.findFirst({
          where: {
            id,
            ownerId: scope.ownerId,
            workspaceId: scope.workspaceId,
          },
          select: { id: true },
        });

        if (!budget) {
          return { kind: "missing" as const };
        }

        await tx.financeBudget.delete({
          where: { id: budget.id },
        });

        return { kind: "deleted" as const };
      }
    );

    if (result.status === "not-found") {
      return errorResponse("Budget not found.", 404);
    }

    if (result.status === "forbidden") {
      return errorResponse(
        "You can view this workspace's finances but cannot delete its budgets.",
        403
      );
    }

    if (result.value.kind === "missing") {
      return errorResponse("Budget not found.", 404);
    }

    return NextResponse.json({ success: true });
  } catch {
    return errorResponse("Unable to delete budget.", 500);
  }
}
