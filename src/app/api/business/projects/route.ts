import { NextResponse } from "next/server";
import { z } from "zod";
import { getAppUser } from "@/lib/current-user";
import { prisma } from "@/lib/prisma";
import {
  getBusinessWorkspaceAccessInTransaction,
  withBusinessWorkspaceLock,
} from "@/lib/business-access";

const schema = z.object({
  name: z.string().trim().min(2).max(120),
  workspaceId: z.string().cuid(),
});

export async function GET() {
  try {
    const user = await getAppUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const projects = await prisma.businessProject.findMany({
      where: {
        workspace: {
          OR: [
            { ownerId: user.id },
            { members: { some: { userId: user.id } } },
          ],
        },
      },
      include: {
        workspace: { select: { id: true, name: true } },
        tasks: {
          orderBy: { createdAt: "desc" },
          include: {
            assignee: {
              select: { id: true, name: true, email: true, imageUrl: true },
            },
          },
        },
      },
      orderBy: { createdAt: "desc" },
    });

    return NextResponse.json({ projects });
  } catch {
    return NextResponse.json(
      { error: "Unable to retrieve projects." },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  try {
    const user = await getAppUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await req.json().catch(() => null);
    const parsed = schema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Enter a valid project name and workspace." },
        { status: 400 }
      );
    }

    const { name, workspaceId } = parsed.data;

    const result = await withBusinessWorkspaceLock(
      workspaceId,
      async (tx) => {
        const access = await getBusinessWorkspaceAccessInTransaction(
          tx,
          user.id,
          workspaceId
        );

        if (!access) {
          return { status: "not_found" as const };
        }

        if (!access.canManageProjects) {
          return { status: "forbidden" as const };
        }

        const project = await tx.businessProject.create({
          data: { name, workspaceId },
          include: { tasks: true },
        });

        return { status: "created" as const, project };
      }
    );

    if (!result.locked || result.value.status === "not_found") {
      return NextResponse.json(
        { error: "Workspace not found." },
        { status: 404 }
      );
    }

    if (result.value.status === "forbidden") {
      return NextResponse.json(
        {
          error:
            "You do not have permission to create projects in this workspace.",
        },
        { status: 403 }
      );
    }

    return NextResponse.json(
      { project: result.value.project },
      { status: 201 }
    );
  } catch {
    return NextResponse.json(
      { error: "Unable to create project." },
      { status: 500 }
    );
  }
}