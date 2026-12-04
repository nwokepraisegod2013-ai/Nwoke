import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { getAppUser } from "@/lib/current-user";
import { prisma } from "@/lib/prisma";
import { resolveFinanceScope } from "@/lib/finance-scope";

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

async function getCategoryScope(userId: string, categoryId: string) {
  const record = await prisma.financeCategory.findUnique({
    where: { id: categoryId },
    select: {
      id: true,
      ownerId: true,
      workspaceId: true,
      type: true,
      name: true,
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
    const access = await getCategoryScope(user.id, id);

    if (!access) return errorResponse("Category not found.", 404);

    if (!access.scope.canManage) {
      return errorResponse(
        "You can view this workspace's finances but cannot modify its categories.",
        403
      );
    }

    const body = await req.json().catch(() => null);
    const parsed = updateSchema.safeParse(body);

    if (!parsed.success) {
      return errorResponse("Invalid category update.");
    }

    if (parsed.data.name) {
      const duplicate = await prisma.financeCategory.findFirst({
        where: {
          id: { not: id },
          ownerId: access.scope.ownerId,
          workspaceId: access.scope.workspaceId,
          type: access.record.type,
          name: {
            equals: parsed.data.name,
            mode: "insensitive",
          },
        },
        select: { id: true },
      });

      if (duplicate) {
        return errorResponse(
          "A category with this name and type already exists."
        );
      }
    }

    const category = await prisma.financeCategory.update({
      where: { id },
      data: parsed.data,
    });

    return NextResponse.json({ category });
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
    const access = await getCategoryScope(user.id, id);

    if (!access) return errorResponse("Category not found.", 404);

    if (!access.scope.canManage) {
      return errorResponse(
        "You can view this workspace's finances but cannot delete its categories.",
        403
      );
    }

    const where = {
      id,
      ownerId: access.scope.ownerId,
      workspaceId: access.scope.workspaceId,
    };

    const result = await prisma.$transaction(
      async (tx) => {
        const category = await tx.financeCategory.findFirst({
          where,
          select: { id: true },
        });

        if (!category) return "not-found";

        const [transactionCount, budgetCount] = await Promise.all([
          tx.financeTransaction.count({
            where: {
              ownerId: access.scope.ownerId,
              workspaceId: access.scope.workspaceId,
              categoryId: id,
            },
          }),
          tx.financeBudget.count({
            where: {
              ownerId: access.scope.ownerId,
              workspaceId: access.scope.workspaceId,
              categoryId: id,
            },
          }),
        ]);

        if (transactionCount > 0 || budgetCount > 0) {
          return "referenced";
        }

        await tx.financeCategory.delete({
          where: { id: category.id },
        });

        return "deleted";
      },
      {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
      }
    );

    if (result === "not-found") {
      return errorResponse("Category not found.", 404);
    }

    if (result === "referenced") {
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