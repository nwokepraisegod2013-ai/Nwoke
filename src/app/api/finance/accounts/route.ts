import { NextResponse } from "next/server";
import {
  FinanceAccountType,
  FinanceTransactionType,
  Prisma,
} from "@prisma/client";
import { z } from "zod";
import { getAppUser } from "@/lib/current-user";
import { prisma } from "@/lib/prisma";
import { resolveFinanceScope } from "@/lib/finance-scope";
import { withFinanceWriteScope } from "@/lib/finance-write";

const moneySchema = z
  .string()
  .regex(/^\d{1,16}(\.\d{1,2})?$/, "Enter a valid amount with up to two decimal places.")
  .refine((value) => new Prisma.Decimal(value).greaterThanOrEqualTo(0), {
    message: "Opening balance cannot be negative.",
  });

const accountSchema = z.object({
  name: z.string().trim().min(2).max(100),
  type: z.nativeEnum(FinanceAccountType).default(FinanceAccountType.CASH),
  currency: z
    .string()
    .trim()
    .regex(/^[A-Za-z]{3}$/)
    .transform((value) => value.toUpperCase())
    .default("NGN"),
  openingBalance: moneySchema.default("0"),
  description: z.string().trim().max(500).nullable().optional(),
  workspaceId: z.string().cuid().nullable().optional(),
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

    const where = {
      ownerId: scope.ownerId,
      workspaceId: scope.workspaceId,
    };

    const accounts = await prisma.financeAccount.findMany({
      where,
      orderBy: [{ isArchived: "asc" }, { createdAt: "desc" }],
    });

    const accountIds = accounts.map((account) => account.id);

    const totals = accountIds.length
      ? await prisma.financeTransaction.groupBy({
          by: ["accountId", "type", "currency"],
          where: {
            ...where,
            accountId: { in: accountIds },
          },
          _sum: { amount: true },
        })
      : [];

    const result = accounts.map((account) => {
      let balance = new Prisma.Decimal(account.openingBalance);

      for (const total of totals) {
        if (
          total.accountId !== account.id ||
          total.currency !== account.currency
        ) {
          continue;
        }

        const amount = total._sum.amount ?? new Prisma.Decimal(0);

        balance =
          total.type === FinanceTransactionType.INCOME
            ? balance.plus(amount)
            : balance.minus(amount);
      }

      return {
        ...account,
        openingBalance: account.openingBalance.toFixed(2),
        balance: balance.toFixed(2),
      };
    });

    return NextResponse.json({ accounts: result });
  } catch {
    return errorResponse("Unable to retrieve accounts.", 500);
  }
}

export async function POST(req: Request) {
  try {
    const user = await getAppUser();

    if (!user) return errorResponse("Unauthorized", 401);

    const body = await req.json().catch(() => null);
    const parsed = accountSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid account details.", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const data = parsed.data;
    const result = await withFinanceWriteScope(
      user.id,
      data.workspaceId ?? null,
      async (tx, scope) =>
        tx.financeAccount.create({
          data: {
            ownerId: scope.ownerId,
            workspaceId: scope.workspaceId,
            name: data.name,
            type: data.type,
            currency: data.currency,
            openingBalance: new Prisma.Decimal(data.openingBalance),
            description: data.description || null,
          },
        })
    );

    if (result.status === "not-found") {
      return errorResponse("Workspace not found or access denied.", 404);
    }

    if (result.status === "forbidden") {
      return errorResponse(
        "You can view this workspace's finances but cannot create accounts.",
        403
      );
    }

    const account = result.value;

    return NextResponse.json(
      {
        account: {
          ...account,
          openingBalance: account.openingBalance.toFixed(2),
          balance: account.openingBalance.toFixed(2),
        },
      },
      { status: 201 }
    );
  } catch {
    return errorResponse("Unable to create account.", 500);
  }
}
