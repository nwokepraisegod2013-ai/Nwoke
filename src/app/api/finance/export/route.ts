import { NextResponse } from "next/server";
import { z } from "zod";
import { getAppUser } from "@/lib/current-user";
import { prisma } from "@/lib/prisma";
import { resolveFinanceScope } from "@/lib/finance-scope";

const MAX_EXPORT_ROWS = 10000;

function errorResponse(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status });
}

function parseDate(value: string | null): Date | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;

  const date = new Date(`${value}T00:00:00.000Z`);

  if (
    Number.isNaN(date.getTime()) ||
    date.toISOString().slice(0, 10) !== value
  ) {
    return null;
  }

  return date;
}

function csvCell(value: unknown): string {
  let text = value === null || value === undefined ? "" : String(value);

  // Prevent spreadsheet formula injection in exported text fields.
  if (/^[\s]*[=+\-@]/.test(text)) {
    text = `'${text}`;
  }

  return `"${text.replace(/"/g, '""')}"`;
}

export async function GET(req: Request) {
  try {
    const user = await getAppUser();

    if (!user) return errorResponse("Unauthorized", 401);

    const url = new URL(req.url);
    const fromParam = url.searchParams.get("from");
    const toParam = url.searchParams.get("to");
    const workspaceParam = url.searchParams.get("workspaceId");

    const fromDate = fromParam ? parseDate(fromParam) : null;
    const toDate = toParam ? parseDate(toParam) : null;

    if (fromParam && !fromDate) {
      return errorResponse("The from date must use YYYY-MM-DD format.");
    }

    if (toParam && !toDate) {
      return errorResponse("The to date must use YYYY-MM-DD format.");
    }

    if (fromDate && toDate && fromDate > toDate) {
      return errorResponse("The start date must not be after the end date.");
    }

    if (
      workspaceParam !== null &&
      !z.string().cuid().safeParse(workspaceParam).success
    ) {
      return errorResponse("Invalid business workspace.");
    }

    const scope = await resolveFinanceScope(
      user.id,
      workspaceParam
    );

    if (!scope) {
      return errorResponse("Finance workspace not found or access denied.", 404);
    }

    const occurredAt: {
      gte?: Date;
      lt?: Date;
    } = {};

    if (fromDate) occurredAt.gte = fromDate;

    if (toDate) {
      const endExclusive = new Date(toDate);
      endExclusive.setUTCDate(endExclusive.getUTCDate() + 1);
      occurredAt.lt = endExclusive;
    }

    const transactions = await prisma.financeTransaction.findMany({
      where: {
        ownerId: scope.ownerId,
        workspaceId: scope.workspaceId,
        ...(Object.keys(occurredAt).length ? { occurredAt } : {}),
      },
      orderBy: [
        { occurredAt: "desc" },
        { createdAt: "desc" },
      ],
      take: MAX_EXPORT_ROWS + 1,
      include: {
        account: { select: { name: true } },
        category: { select: { name: true } },
        workspace: { select: { name: true } },
        note: { select: { title: true } },
      },
    });

    const truncated = transactions.length > MAX_EXPORT_ROWS;
    const rows = transactions.slice(0, MAX_EXPORT_ROWS);

    const headers = [
      "Transaction ID",
      "Date",
      "Type",
      "Description",
      "Amount",
      "Currency",
      "Account",
      "Category",
      "Business Workspace",
      "Related Note",
      "Reference",
      "Created At",
    ];

    const csvRows = rows.map((transaction) => [
      transaction.id,
      transaction.occurredAt.toISOString(),
      transaction.type,
      transaction.description,
      transaction.amount.toFixed(2),
      transaction.currency,
      transaction.account?.name ?? "",
      transaction.category?.name ?? "",
      transaction.workspace?.name ?? "",
      transaction.note?.title ?? "",
      transaction.reference ?? "",
      transaction.createdAt.toISOString(),
    ]);

    const csv = [
      headers.map(csvCell).join(","),
      ...csvRows.map((row) => row.map(csvCell).join(",")),
    ].join("\r\n");

    const scopeFilename = scope.workspaceId ? "business" : "personal";
    const filename = `nwoke-finance-${scopeFilename}-transactions-${new Date()
      .toISOString()
      .slice(0, 10)}.csv`;

    return new Response("\uFEFF" + csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "private, no-store",
        "X-Export-Row-Count": String(rows.length),
        "X-Export-Truncated": String(truncated),
      },
    });
  } catch {
    return errorResponse("Unable to export finance transactions.", 500);
  }
}