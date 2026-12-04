import { NextResponse } from "next/server";
import { FinanceTransactionType, Prisma } from "@prisma/client";
import { getAppUser } from "@/lib/current-user";
import { prisma } from "@/lib/prisma";
import { resolveFinanceScope } from "@/lib/finance-scope";
import { z } from "zod";

const ZERO = new Prisma.Decimal(0);

function errorResponse(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status });
}

function lagosDateParts() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Lagos",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());

  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));

  return {
    year: Number(values.year),
    month: Number(values.month),
    day: Number(values.day),
  };
}

function dateString(year: number, month: number, day: number) {
  return new Date(Date.UTC(year, month - 1, day))
    .toISOString()
    .slice(0, 10);
}

function parseDate(value: string | null): Date | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;

  const date = new Date(`${value}T00:00:00.000Z`);

  if (Number.isNaN(date.getTime())) return null;

  return date.toISOString().slice(0, 10) === value ? date : null;
}

function decimalString(value: Prisma.Decimal) {
  return value.toFixed(2);
}

export async function GET(req: Request) {
  try {
    const user = await getAppUser();

    if (!user) return errorResponse("Unauthorized", 401);

    const url = new URL(req.url);
    const fromParam = url.searchParams.get("from");
    const toParam = url.searchParams.get("to");
    const workspaceId = url.searchParams.get("workspaceId");

    if (workspaceId && !z.string().cuid().safeParse(workspaceId).success) {
      return errorResponse("Invalid workspace identifier.");
    }

    const scope = await resolveFinanceScope(user.id, workspaceId);

    if (!scope) {
      return errorResponse("Workspace not found or access denied.", 404);
    }

    const today = lagosDateParts();
    const defaultFrom = dateString(today.year, today.month, 1);
    const defaultTo = dateString(today.year, today.month, today.day);

    const fromDate = fromParam ? parseDate(fromParam) : parseDate(defaultFrom);
    const toDate = toParam ? parseDate(toParam) : parseDate(defaultTo);

    if (!fromDate || !toDate) {
      return errorResponse("Dates must use the YYYY-MM-DD format.");
    }

    const endExclusive = new Date(toDate);
    endExclusive.setUTCDate(endExclusive.getUTCDate() + 1);

    if (fromDate >= endExclusive) {
      return errorResponse("The start date must not be after the end date.");
    }

    const rangeDays =
      (endExclusive.getTime() - fromDate.getTime()) / 86400000;

    if (rangeDays > 366) {
      return errorResponse("Report date ranges cannot exceed 366 days.");
    }

    const scopeWhere = {
      ownerId: scope.ownerId,
      workspaceId: scope.workspaceId,
    };

    const periodWhere = {
      ...scopeWhere,
      occurredAt: {
        gte: fromDate,
        lt: endExclusive,
      },
    };

    const [summaryGroups, categoryGroups, categories, monthlyGroups] =
      await Promise.all([
        prisma.financeTransaction.groupBy({
          by: ["currency", "type"],
          where: periodWhere,
          _sum: { amount: true },
          _count: { _all: true },
        }),

        prisma.financeTransaction.groupBy({
          by: ["currency", "type", "categoryId"],
          where: periodWhere,
          _sum: { amount: true },
          _count: { _all: true },
        }),

        prisma.financeCategory.findMany({
          where: scopeWhere,
          select: {
            id: true,
            name: true,
            color: true,
            type: true,
          },
        }),

        prisma.$queryRaw<
          Array<{
            month: Date;
            currency: string;
            type: FinanceTransactionType;
            amount: Prisma.Decimal | null;
          }>
        >(Prisma.sql`
          SELECT
            DATE_TRUNC('month', "occurredAt") AS "month",
            "currency",
            "type",
            SUM("amount") AS "amount"
          FROM "FinanceTransaction"
          WHERE
            "ownerId" = ${scope.ownerId}
            AND "workspaceId" IS NOT DISTINCT FROM ${scope.workspaceId}
            AND "occurredAt" >= ${fromDate}
            AND "occurredAt" < ${endExclusive}
          GROUP BY
            DATE_TRUNC('month', "occurredAt"),
            "currency",
            "type"
          ORDER BY
            "month" ASC,
            "currency" ASC
        `),
      ]);

    const currencySummaries = summaryGroups.map((group) => {
      const amount = group._sum.amount ?? ZERO;

      return {
        currency: group.currency,
        type: group.type,
        total: decimalString(amount),
        transactionCount: group._count._all,
      };
    });

    const categoryMap = new Map(
      categories.map((category) => [category.id, category])
    );

    const categoryName = (categoryId: string | null) =>
      categoryId
        ? categoryMap.get(categoryId)?.name ?? "Uncategorised"
        : "Uncategorised";

    const categoryBreakdown = [...categoryGroups]
      .sort((a, b) => {
        const currencyOrder = a.currency.localeCompare(b.currency);
        if (currencyOrder !== 0) return currencyOrder;

        const typeOrder = a.type.localeCompare(b.type);
        if (typeOrder !== 0) return typeOrder;

        const amountA = a._sum.amount ?? ZERO;
        const amountB = b._sum.amount ?? ZERO;
        const amountOrder = amountB.comparedTo(amountA) ?? 0;

        return amountOrder !== 0
          ? amountOrder
          : categoryName(a.categoryId).localeCompare(categoryName(b.categoryId));
      })
      .map((group) => {
        const category = group.categoryId
          ? categoryMap.get(group.categoryId)
          : null;

        return {
          categoryId: group.categoryId,
          categoryName: category?.name ?? "Uncategorised",
          categoryColor: category?.color ?? null,
          currency: group.currency,
          type: group.type,
          total: decimalString(group._sum.amount ?? ZERO),
          transactionCount: group._count._all,
        };
      });

    const currencies = [
      ...new Set(summaryGroups.map((group) => group.currency)),
    ].sort();

    const monthlyMap = new Map<
      string,
      {
        income: Prisma.Decimal;
        expenses: Prisma.Decimal;
      }
    >();

    for (const group of monthlyGroups) {
      const month = group.month.toISOString().slice(0, 7);
      const key = `${month}:${group.currency}`;

      const entry = monthlyMap.get(key) ?? {
        income: ZERO,
        expenses: ZERO,
      };

      const amount = group.amount ?? ZERO;

      if (group.type === FinanceTransactionType.INCOME) {
        entry.income = amount;
      } else {
        entry.expenses = amount;
      }

      monthlyMap.set(key, entry);
    }

    const cashFlow: Array<{
      month: string;
      currency: string;
      income: string;
      expenses: string;
      netCashMovement: string;
    }> = [];

    const firstMonth = new Date(
      Date.UTC(fromDate.getUTCFullYear(), fromDate.getUTCMonth(), 1)
    );

    const lastMonth = new Date(
      Date.UTC(endExclusive.getUTCFullYear(), endExclusive.getUTCMonth(), 1)
    );

    for (
      const cursor = new Date(firstMonth);
      cursor <= lastMonth;
      cursor.setUTCMonth(cursor.getUTCMonth() + 1)
    ) {
      const month = cursor.toISOString().slice(0, 7);

      for (const currency of currencies) {
        const entry = monthlyMap.get(`${month}:${currency}`) ?? {
          income: ZERO,
          expenses: ZERO,
        };

        cashFlow.push({
          month,
          currency,
          income: decimalString(entry.income),
          expenses: decimalString(entry.expenses),
          netCashMovement: decimalString(
            entry.income.minus(entry.expenses)
          ),
        });
      }
    }

    const profitAndLoss = currencies.map((currency) => {
      const incomeGroup = summaryGroups.find(
        (group) =>
          group.currency === currency &&
          group.type === FinanceTransactionType.INCOME
      );

      const expenseGroup = summaryGroups.find(
        (group) =>
          group.currency === currency &&
          group.type === FinanceTransactionType.EXPENSE
      );

      const income = incomeGroup?._sum.amount ?? ZERO;
      const expenses = expenseGroup?._sum.amount ?? ZERO;

      return {
        currency,
        income: decimalString(income),
        expenses: decimalString(expenses),
        netProfit: decimalString(income.minus(expenses)),
        incomeCount: incomeGroup?._count._all ?? 0,
        expenseCount: expenseGroup?._count._all ?? 0,
        totalTransactions:
          (incomeGroup?._count._all ?? 0) +
          (expenseGroup?._count._all ?? 0),
      };
    });

    return NextResponse.json(
      {
        period: {
          from: fromDate.toISOString().slice(0, 10),
          to: toDate.toISOString().slice(0, 10),
        },
        basis: "CASH",
        profitAndLoss,
        currencySummaries,
        categoryBreakdown,
        cashFlow,
      },
      {
        headers: {
          "Cache-Control": "private, no-store",
        },
      }
    );
  } catch (error) {
    console.error("Finance reports API error:", error);
    return errorResponse("Unable to generate finance reports.", 500);
  }
}