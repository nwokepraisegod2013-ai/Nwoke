import { NextResponse } from "next/server";
import { FinanceCategoryType, Prisma } from "@prisma/client";
import { z } from "zod";
import { getAppUser } from "@/lib/current-user";
import { prisma } from "@/lib/prisma";
import { resolveFinanceScope } from "@/lib/finance-scope";
import { withFinanceWriteScope } from "@/lib/finance-write";

const categorySchema = z.object({
  name: z.string().trim().min(2).max(60),
  type: z.nativeEnum(FinanceCategoryType),
  color: z.string().regex(/^#[0-9A-Fa-f]{6}$/).default("#3157D5"),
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

    const categories = await prisma.financeCategory.findMany({
      where: {
        ownerId: scope.ownerId,
        workspaceId: scope.workspaceId,
      },
      orderBy: [{ type: "asc" }, { name: "asc" }],
      include: {
        _count: {
          select: {
            transactions: true,
            budgets: true,
          },
        },
      },
    });

    return NextResponse.json({ categories });
  } catch {
    return errorResponse("Unable to retrieve categories.", 500);
  }
}

export async function POST(req: Request) {
  try {
    const user = await getAppUser();

    if (!user) return errorResponse("Unauthorized", 401);

    const body = await req.json().catch(() => null);
    const parsed = categorySchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid category details.", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const data = parsed.data;

    const result = await withFinanceWriteScope(
      user.id,
      data.workspaceId ?? null,
      async (tx, scope) => {
        const existing = await tx.financeCategory.findFirst({
          where: {
            ownerId: scope.ownerId,
            workspaceId: scope.workspaceId,
            name: { equals: data.name, mode: "insensitive" },
            type: data.type,
          },
          select: { id: true },
        });

        if (existing) {
          return { kind: "duplicate" as const };
        }

        const category = await tx.financeCategory.create({
          data: {
            ownerId: scope.ownerId,
            workspaceId: scope.workspaceId,
            name: data.name,
            type: data.type,
            color: data.color,
          },
        });

        return { kind: "created" as const, category };
      }
    );

    if (result.status === "not-found") {
      return errorResponse("Workspace not found or access denied.", 404);
    }

    if (result.status === "forbidden") {
      return errorResponse(
        "You can view this workspace's finances but cannot create categories.",
        403
      );
    }

    if (result.value.kind === "duplicate") {
      return errorResponse(
        "A category with this name and type already exists."
      );
    }

    return NextResponse.json(
      { category: result.value.category },
      { status: 201 }
    );
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      return errorResponse("This category already exists.");
    }

    return errorResponse("Unable to create category.", 500);
  }
}
