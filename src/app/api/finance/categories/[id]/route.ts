import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { getAppUser } from "@/lib/current-user";
import { prisma } from "@/lib/prisma";
import { withFinanceWriteScope } from "@/lib/finance-write";

type RouteContext = { params: Promise<{ id: string }> };

const updateSchema = z.object({
  name: z.string().trim().min(2).max(60).optional(),
  color: z.string().regex(/^#[0-9A-Fa-f]{6}$/).optional(),
}).strict().refine((data) => Object.keys(data).length > 0, {
  message: "Provide at least one field to update.",
});

function errorResponse(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status });
}

async function getCategoryWorkspaceId(categoryId: string) {
  return prisma.financeCategory.findUnique({
    where: { id: categoryId },
    select: { id: true, workspaceId: true },
  });
}

export async function PATCH(req: Request, { params }: RouteContext) {
  try {
    const user = await getAppUser();
    if (!user) return errorResponse("Unauthorized", 401);

    const { id } = await params;
    const locator = await getCategoryWorkspaceId(id);

    if (!locator) return errorResponse("Category not found.", 404);

    const body = await req.json().catch(() => null);
    const parsed = updateSchema.safeParse(body);

    if (!parsed.success) {
      return errorResponse("Invalid category update.");
    }

    const result = await withFinanceWriteScope(
      user.id,
      locator.workspaceId,
      async (tx, scope) => {
        const lockedCategories = await tx.$queryRaw<Array<{ id: string }>>`
          SELECT "id"
          FROM "FinanceCategory"
          WHERE "id" = ${id}
          FOR UPDATE
        `;

        if (lockedCategories.length === 0) {
          return { kind: "missing" as const };
        }
        const current = await tx.financeCategory.findFirst({
          where: {
            id,
            ownerId: scope.ownerId,
            workspaceId: scope.workspaceId,
          },
          select: {
            id: true,
            type: true,
          },
        });

        if (!current) {
          return { kind: "missing" as const };
        }

        if (parsed.data.name) {
          const duplicate = await tx.financeCategory.findFirst({
            where: {
              id: { not: id },
              ownerId: scope.ownerId,
              workspaceId: scope.workspaceId,
              type: current.type,
              name: {
                equals: parsed.data.name,
                mode: "insensitive",
              },
            },
            select: { id: true },
          });

          if (duplicate) {
            return { kind: "duplicate" as const };
          }
        }

        const category = await tx.financeCategory.update({
          where: { id: current.id },
          data: parsed.data,
        });

        return { kind: "updated" as const, category };
      }
    );

    if (result.status === "not-found") {
      return errorResponse("Category not found.", 404);
    }

    if (result.status === "forbidden") {
      return errorResponse(
        "You can view this workspace's finances but cannot modify its categories.",
        403
      );
    }

    if (result.value.kind === "missing") {
      return errorResponse("Category not found.", 404);
    }

    if (result.value.kind === "duplicate") {
      return errorResponse(
        "A category with this name and type already exists."
      );
    }

    return NextResponse.json({ category: result.value.category });
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      return errorResponse("This category already exists.");
    }

    return errorResponse("Unable to update category.", 500);
  }
}

export async function DELETE(_req: Request, { params }: RouteContext) {
  try {
    const user = await getAppUser();
    if (!user) return errorResponse("Unauthorized", 401);

    const { id } = await params;
    const locator = await getCategoryWorkspaceId(id);

    if (!locator) return errorResponse("Category not found.", 404);

    const result = await withFinanceWriteScope(
      user.id,
      locator.workspaceId,
      async (tx, scope) => {
        const lockedCategories = await tx.$queryRaw<Array<{ id: string }>>`
          SELECT "id"
          FROM "FinanceCategory"
          WHERE "id" = ${id}
          FOR UPDATE
        `;

        if (lockedCategories.length === 0) {
          return { kind: "missing" as const };
        }
        const category = await tx.financeCategory.findFirst({
          where: {
            id,
            ownerId: scope.ownerId,
            workspaceId: scope.workspaceId,
          },
          select: { id: true },
        });

        if (!category) {
          return { kind: "missing" as const };
        }

        const [transactionCount, budgetCount] = await Promise.all([
          tx.financeTransaction.count({
            where: {
              ownerId: scope.ownerId,
              workspaceId: scope.workspaceId,
              categoryId: id,
            },
          }),
          tx.financeBudget.count({
            where: {
              ownerId: scope.ownerId,
              workspaceId: scope.workspaceId,
              categoryId: id,
            },
          }),
        ]);

        if (transactionCount > 0 || budgetCount > 0) {
          return { kind: "referenced" as const };
        }

        await tx.financeCategory.delete({
          where: { id: category.id },
        });

        return { kind: "deleted" as const };
      }
    );

    if (result.status === "not-found") {
      return errorResponse("Category not found.", 404);
    }

    if (result.status === "forbidden") {
      return errorResponse(
        "You can view this workspace's finances but cannot delete its categories.",
        403
      );
    }

    if (result.value.kind === "missing") {
      return errorResponse("Category not found.", 404);
    }

    if (result.value.kind === "referenced") {
      return errorResponse(
        "This category is referenced by financial records. Remove or reassign those records before deleting it.",
        409
      );
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      (error.code === "P2034" || error.code === "P2003")
    ) {
      return errorResponse(
        "The category changed while it was being deleted. Refresh the finance records and try again.",
        409
      );
    }

    return errorResponse("Unable to delete category.", 500);
  }
}
