import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { getAppUser } from "@/lib/current-user";
import { withBusinessWorkspaceLock, getBusinessWorkspaceAccessInTransaction } from "@/lib/business-access";

const updateSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  description: z.string().max(500).nullable().optional(),
}).strict().refine(
  (data) => data.name !== undefined || data.description !== undefined,
  { message: "Provide at least one field to update." }
);

type RouteContext = { params: Promise<{ id: string }> };

export async function PATCH(req: Request, context: RouteContext) {
  try {
    const user = await getAppUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await context.params;
    const body = await req.json().catch(() => null);
    const parsed = updateSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Enter valid workspace details." },
        { status: 400 }
      );
    }

    const result = await withBusinessWorkspaceLock(id, async (tx) => {
      const access = await getBusinessWorkspaceAccessInTransaction(
        tx,
        user.id,
        id
      );

      if (!access) {
        return { status: "not_found" as const };
      }

      if (!access.canEditWorkspace) {
        return { status: "forbidden" as const };
      }

      const workspace = await tx.businessWorkspace.update({
        where: { id },
        data: parsed.data,
        select: {
          id: true,
          name: true,
          description: true,
          createdAt: true,
        },
      });

      return { status: "updated" as const, workspace };
    });

    if (!result.locked || result.value.status === "not_found") {
      return NextResponse.json(
        { error: "Workspace not found." },
        { status: 404 }
      );
    }

    if (result.value.status === "forbidden") {
      return NextResponse.json(
        { error: "You do not have permission to edit this workspace." },
        { status: 403 }
      );
    }

    return NextResponse.json({ workspace: result.value.workspace });
  } catch {
    return NextResponse.json(
      { error: "Unable to update workspace." },
      { status: 500 }
    );
  }
}

export async function DELETE(_req: Request, context: RouteContext) {
  try {
    const user = await getAppUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await context.params;

    const result = await withBusinessWorkspaceLock(id, async (tx) => {
      const access = await getBusinessWorkspaceAccessInTransaction(
        tx,
        user.id,
        id
      );

      if (!access) {
        return { status: "not_found" as const };
      }

      if (!access.canDeleteWorkspace) {
        return { status: "forbidden" as const };
      }

      const financeCounts = await Promise.all([
        tx.financeAccount.count({ where: { workspaceId: id } }),
        tx.financeCategory.count({ where: { workspaceId: id } }),
        tx.financeTransaction.count({ where: { workspaceId: id } }),
        tx.financeBudget.count({ where: { workspaceId: id } }),
      ]);

      if (financeCounts.some((count) => count > 0)) {
        return {
          status: "has_finance_records" as const,
          financeRecords: {
            accounts: financeCounts[0],
            categories: financeCounts[1],
            transactions: financeCounts[2],
            budgets: financeCounts[3],
          },
        };
      }

      await tx.businessWorkspace.delete({ where: { id } });

      return { status: "deleted" as const };
    });

    if (!result.locked || result.value.status === "not_found") {
      return NextResponse.json(
        { error: "Workspace not found." },
        { status: 404 }
      );
    }

    if (result.value.status === "forbidden") {
      return NextResponse.json(
        { error: "Only the workspace owner can delete it." },
        { status: 403 }
      );
    }

    if (result.value.status === "has_finance_records") {
      return NextResponse.json(
        {
          error:
            "This workspace contains financial records. Remove or reassign its finance records before deleting the workspace.",
          financeRecords: result.value.financeRecords,
        },
        { status: 409 }
      );
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2003"
    ) {
      return NextResponse.json(
        {
          error:
            "This workspace still has related records. Remove dependent records before deleting it.",
        },
        { status: 409 }
      );
    }

    return NextResponse.json(
      { error: "Unable to delete workspace." },
      { status: 500 }
    );
  }
}