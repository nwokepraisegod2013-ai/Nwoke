import { NextResponse } from "next/server";
import { z } from "zod";
import { getAppUser } from "@/lib/current-user";
import {
  getBusinessWorkspaceAccessInTransaction,
  withBusinessWorkspaceLock,
} from "@/lib/business-access";

const querySchema = z.object({
  workspaceId: z.string().cuid(),
});

export async function GET(req: Request) {
  try {
    const user = await getAppUser();

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const url = new URL(req.url);
    const parsed = querySchema.safeParse({
      workspaceId: url.searchParams.get("workspaceId"),
    });

    if (!parsed.success) {
      return NextResponse.json(
        { error: "A valid workspace ID is required." },
        { status: 400 }
      );
    }

    const result = await withBusinessWorkspaceLock(
      parsed.data.workspaceId,
      async (tx) => {
        const access = await getBusinessWorkspaceAccessInTransaction(
          tx,
          user.id,
          parsed.data.workspaceId
        );

        if (!access) {
          return { kind: "not-found" as const };
        }

        if (!access.canManageTasks) {
          return { kind: "forbidden" as const };
        }

        const workspace = await tx.businessWorkspace.findUnique({
          where: { id: parsed.data.workspaceId },
          select: {
            owner: {
              select: {
                id: true,
                name: true,
                email: true,
                imageUrl: true,
              },
            },
            members: {
              select: {
                role: true,
                user: {
                  select: {
                    id: true,
                    name: true,
                    email: true,
                    imageUrl: true,
                  },
                },
              },
            },
          },
        });

        if (!workspace) {
          return { kind: "not-found" as const };
        }

        const people = new Map<
          string,
          {
            id: string;
            name: string | null;
            email: string | null;
            imageUrl: string | null;
            role: string;
          }
        >();

        people.set(workspace.owner.id, {
          ...workspace.owner,
          role: "OWNER",
        });

        for (const member of workspace.members) {
          if (!people.has(member.user.id)) {
            people.set(member.user.id, {
              ...member.user,
              role: member.role,
            });
          }
        }

        const assignees = Array.from(people.values()).sort((a, b) => {
          const aName = a.name || a.email || "";
          const bName = b.name || b.email || "";
          return aName.localeCompare(bName);
        });

        return { kind: "success" as const, assignees };
      }
    );

    if (!result.locked || result.value.kind === "not-found") {
      return NextResponse.json(
        { error: "Workspace not found." },
        { status: 404 }
      );
    }

    if (result.value.kind === "forbidden") {
      return NextResponse.json(
        { error: "You do not have permission to assign workspace tasks." },
        { status: 403 }
      );
    }

    return NextResponse.json({ assignees: result.value.assignees });
  } catch {
    return NextResponse.json(
      { error: "Unable to retrieve workspace assignees." },
      { status: 500 }
    );
  }
}