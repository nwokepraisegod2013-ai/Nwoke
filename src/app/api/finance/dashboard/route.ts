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

function parseDate(value: string | null): Date | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;

  const date = new Date(`${value}T00:00:00.000Z`);

  return date.toISOString().slice(0, 10) === value ? date : null;
}

function dateString(year: number, month: number, day: number) {
  return new Date(Date.UTC(year, month - 1, day))
    .toISOString()
    .slice(0, 10);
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

    const scopeWhere = {
      ownerId: scope.ownerId,
      workspaceId: scope.workspaceId,
    };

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
      return errorResponse("Dashboard date ranges cannot exceed 366 days.");
    }

    const periodWhere = {
      ...scopeWhere,
      occurredAt: {
        gte: fromDate,
        lt: endExclusive,
      },
    };

    // Income and expenses are grouped by currency.
    const periodGroups = await prisma.financeTransaction.groupBy({
      by: ["currency", "type"],
      where: periodWhere,
      _sum: { amount: true },
      _count: { _all: true },
    });

    const currencyMap = new Map<
      string,
      {
        income: Prisma.Decimal;
        expenses: Prisma.Decimal;
        incomeCount: number;
        expenseCount: number;
      }
    >();

    for (const group of periodGroups) {
      const entry = currencyMap.get(group.currency) ?? {
        income: ZERO,
        expenses: ZERO,
        incomeCount: 0,
        expenseCount: 0,
      };

      const amount = group._sum.amount ?? ZERO;

      if (group.type === FinanceTransactionType.INCOME) {
        entry.income = amount;
        entry.incomeCount = group._count._all;
      } else {
        entry.expenses = amount;
        entry.expenseCount = group._count._all;
      }

      currencyMap.set(group.currency, entry);
    }

    const currencyTotals = Array.from(currencyMap.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([currency, values]) => ({
        currency,
        income: decimalString(values.income),
        expenses: decimalString(values.expenses),
        netCashMovement: decimalString(values.income.minus(values.expenses)),
        incomeCount: values.incomeCount,
        expenseCount: values.expenseCount,
      }));

    // Account balances: opening balance + income - expenses.
    const accounts = await prisma.financeAccount.findMany({
      where: {
        ...scopeWhere,
        isArchived: false,
      },
      select: {
        id: true,
        name: true,
        type: true,
        currency: true,
        openingBalance: true,
      },
      orderBy: { createdAt: "asc" },
    });

    const accountIds = accounts.map((account) => account.id);

    const accountGroups = accountIds.length
      ? await prisma.financeTransaction.groupBy({
          by: ["accountId", "currency", "type"],
          where: {
            ...scopeWhere,
            accountId: { in: accountIds },
          },
          _sum: { amount: true },
        })
      : [];

    const accountBalances = accounts.map((account) => {
      let balance = new Prisma.Decimal(account.openingBalance);

      for (const group of accountGroups) {
        if (
          group.accountId !== account.id ||
          group.currency !== account.currency
        ) {
          continue;
        }

        const amount = group._sum.amount ?? ZERO;

        balance =
          group.type === FinanceTransactionType.INCOME
            ? balance.plus(amount)
            : balance.minus(amount);
      }

      return {
        id: account.id,
        name: account.name,
        type: account.type,
        currency: account.currency,
        openingBalance: decimalString(
          new Prisma.Decimal(account.openingBalance)
        ),
        balance: decimalString(balance),
      };
    });

    // Six calendar months of cash flow, grouped by currency.
    const cashFlowMonths: Array<{
      month: string;
      currencies: Array<{
        currency: string;
        income: string;
        expenses: string;
        netCashMovement: string;
      }>;
    }> = [];

    const currentMonthStart = new Date(
      Date.UTC(today.year, today.month - 1, 1)
    );

    const monthStarts = Array.from({ length: 6 }, (_, index) => {
      const date = new Date(currentMonthStart);
      date.setUTCMonth(date.getUTCMonth() - (5 - index));
      return date;
    });

    const monthlyGroups = await Promise.all(
      monthStarts.map((monthStart) => {
        const nextStart = new Date(monthStart);
        nextStart.setUTCMonth(nextStart.getUTCMonth() + 1);

        return prisma.financeTransaction.groupBy({
          by: ["currency", "type"],
          where: {
            ...scopeWhere,
            occurredAt: {
              gte: monthStart,
              lt: nextStart,
            },
          },
          _sum: { amount: true },
        });
      })
    );

    for (let index = 0; index < monthStarts.length; index++) {
      const monthStart = monthStarts[index];
      const groups = monthlyGroups[index];

      const monthlyMap = new Map<
        string,
        { income: Prisma.Decimal; expenses: Prisma.Decimal }
      >();

      for (const group of groups) {
        const entry = monthlyMap.get(group.currency) ?? {
          income: ZERO,
          expenses: ZERO,
        };

        const amount = group._sum.amount ?? ZERO;

        if (group.type === FinanceTransactionType.INCOME) {
          entry.income = amount;
        } else {
          entry.expenses = amount;
        }

        monthlyMap.set(group.currency, entry);
      }

      cashFlowMonths.push({
        month: monthStart.toISOString().slice(0, 7),
        currencies: Array.from(monthlyMap.entries())
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([currency, values]) => ({
            currency,
            income: decimalString(values.income),
            expenses: decimalString(values.expenses),
            netCashMovement: decimalString(
              values.income.minus(values.expenses)
            ),
          })),
      });
    }

    // Budgets overlapping the selected dashboard period.
    const budgets = await prisma.financeBudget.findMany({
      where: {
        ...scopeWhere,
        startDate: { lt: endExclusive },
        endDate: { gte: fromDate },
      },
      orderBy: { endDate: "asc" },
      take: 10,
      include: {
        category: {
          select: { id: true, name: true, color: true },
        },
        workspace: {
          select: { id: true, name: true },
        },
      },
    });

    const budgetResults = await Promise.all(
      budgets.map(async (budget) => {
        const budgetStart =
          budget.startDate > fromDate ? budget.startDate : fromDate;

        // Budget end dates are inclusive calendar dates.
        const budgetEndExclusive = new Date(
          Date.UTC(
            budget.endDate.getUTCFullYear(),
            budget.endDate.getUTCMonth(),
            budget.endDate.getUTCDate() + 1
          )
        );

        const budgetEnd =
          budgetEndExclusive < endExclusive
            ? budgetEndExclusive
            : endExclusive;

        const actual = await prisma.financeTransaction.aggregate({
          where: {
            ...scopeWhere,
            type: FinanceTransactionType.EXPENSE,
            currency: budget.currency,
            occurredAt: {
              gte: budgetStart,
              lt: budgetEnd,
            },
            ...(budget.categoryId
              ? { categoryId: budget.categoryId }
              : {}),

          },
          _sum: { amount: true },
        });

        const spent = actual._sum.amount ?? ZERO;
        const remaining = new Prisma.Decimal(budget.amount).minus(spent);
        const utilization = spent
          .dividedBy(budget.amount)
          .times(100);

        return {
          ...budget,
          amount: decimalString(new Prisma.Decimal(budget.amount)),
          spent: decimalString(spent),
          remaining: decimalString(remaining),
          utilizationPercentage: decimalString(
            utilization.toDecimalPlaces(2)
          ),
          isOverBudget: spent.greaterThan(budget.amount),
        };
      })
    );

    const recentTransactions =
      await prisma.financeTransaction.findMany({
        where: scopeWhere,
        orderBy: [
          { occurredAt: "desc" },
          { createdAt: "desc" },
        ],
        take: 8,
        include: {
          account: {
            select: { id: true, name: true },
          },
          category: {
            select: { id: true, name: true, color: true },
          },
          workspace: {
            select: { id: true, name: true },
          },
        },
      });

    return NextResponse.json({
      period: {
        from: fromDate.toISOString().slice(0, 10),
        to: toDate.toISOString().slice(0, 10),
      },
      currencyTotals,
      accountBalances,
      cashFlow: cashFlowMonths,
      budgets: budgetResults,
      recentTransactions: recentTransactions.map((transaction) => ({
        ...transaction,
        amount: decimalString(new Prisma.Decimal(transaction.amount)),
      })),
    });
  } catch {
    return errorResponse("Unable to load the finance dashboard.", 500);
  }
}
