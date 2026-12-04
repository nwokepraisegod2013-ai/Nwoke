import { NextResponse } from "next/server";
import { FinanceCategoryType, Prisma } from "@prisma/client";
import { z } from "zod";
import { getAppUser } from "@/lib/current-user";
import { prisma } from "@/lib/prisma";
import { resolveFinanceScope } from "@/lib/finance-scope";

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

async function getBudgetScope(userId: string, budgetId: string) {
  const record = await prisma.financeBudget.findUnique({
    where: { id: budgetId },
    select: {
      id: true,
      ownerId: true,
      workspaceId: true,
      startDate: true,
      endDate: true,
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
    const access = await getBudgetScope(user.id, id);

    if (!access) return errorResponse("Budget not found.", 404);

    if (!access.scope.canManage) {
      return errorResponse(
        "You can view this workspace's finances but cannot modify its budgets.",
        403
      );
    }

    const body = await req.json().catch(() => null);
    const parsed = updateSchema.safeParse(body);

    if (!parsed.success) {
      return errorResponse("Invalid budget update.");
    }

    const data = parsed.data;
    const startDate = data.startDate ?? access.record.startDate;
    const endDate = data.endDate ?? access.record.endDate;

    if (endDate < startDate) {
      return errorResponse("End date must not be before start date.");
    }

    if (data.categoryId !== undefined && data.categoryId !== null) {
      const category = await prisma.financeCategory.findFirst({
        where: {
          id: data.categoryId,
          ownerId: access.scope.ownerId,
          workspaceId: access.scope.workspaceId,
          type: FinanceCategoryType.EXPENSE,
        },
        select: { id: true },
      });

      if (!category) {
        return errorResponse(
          "Invalid expense category for this finance scope."
        );
      }
    }

    const budget = await prisma.financeBudget.update({
      where: { id: access.record.id },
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
    const access = await getBudgetScope(user.id, id);

    if (!access) return errorResponse("Budget not found.", 404);

    if (!access.scope.canManage) {
      return errorResponse(
        "You can view this workspace's finances but cannot delete its budgets.",
        403
      );
    }

    const budget = await prisma.financeBudget.findFirst({
      where: {
        id,
        ownerId: access.scope.ownerId,
        workspaceId: access.scope.workspaceId,
      },
      select: { id: true },
    });

    if (!budget) return errorResponse("Budget not found.", 404);

    await prisma.financeBudget.delete({
      where: { id: budget.id },
    });

    return NextResponse.json({ success: true });
  } catch {
    return errorResponse("Unable to delete budget.", 500);
  }
}