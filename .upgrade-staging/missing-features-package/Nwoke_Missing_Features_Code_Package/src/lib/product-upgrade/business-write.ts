import { Prisma, BusinessWorkspaceRole } from "@prisma/client";
import { prisma } from "@/lib/prisma";

type Access = { role: "OWNER" | BusinessWorkspaceRole; ownerId: string };

async function lockWorkspace(tx: Prisma.TransactionClient, workspaceId: string) {
  // Every workspace-member mutation must acquire this same lock before changing
  // membership. Otherwise the lock cannot serialize revocation vs. writes.
  const rows = await tx.$queryRaw<Array<{ id: string; ownerId: string }>>`
    SELECT "id", "ownerId"
    FROM "BusinessWorkspace"
    WHERE "id" = ${workspaceId}
    FOR UPDATE
  `;
  return rows[0] ?? null;
}

async function readAccess(
  tx: Prisma.TransactionClient,
  userId: string,
  workspaceId: string
): Promise<Access | null> {
  const workspace = await tx.businessWorkspace.findUnique({
    where: { id: workspaceId },
    select: {
      ownerId: true,
      members: { where: { userId }, select: { role: true }, take: 1 },
    },
  });
  if (!workspace) return null;
  if (workspace.ownerId === userId) return { role: "OWNER", ownerId: workspace.ownerId };
  const membership = workspace.members[0];
  return membership ? { role: membership.role, ownerId: workspace.ownerId } : null;
}

function canManageProjects(role: Access["role"]) {
  return role === "OWNER" || role === "ADMIN" || role === "MANAGER";
}

export async function createProjectWithWorkspaceAuthorization(
  userId: string,
  input: {
    workspaceId: string;
    name: string;
    description?: string | null;
    objective?: string | null;
    startDate?: Date | null;
    endDate?: Date | null;
    budget?: Prisma.Decimal | null;
    ownerUserId?: string | null;
  }
) {
  return prisma.$transaction(async (tx) => {
    const workspace = await lockWorkspace(tx, input.workspaceId);
    if (!workspace) return { kind: "NOT_FOUND" as const };

    const access = await readAccess(tx, userId, input.workspaceId);
    if (!access) return { kind: "NOT_FOUND" as const };
    if (!canManageProjects(access.role)) return { kind: "FORBIDDEN" as const };

    if (input.ownerUserId) {
      const isMember = await tx.businessWorkspaceMember.findUnique({
        where: { workspaceId_userId: { workspaceId: input.workspaceId, userId: input.ownerUserId } },
        select: { id: true },
      });
      if (!isMember && workspace.ownerId !== input.ownerUserId) {
        return { kind: "INVALID_ASSIGNEE" as const };
      }
    }

    const project = await tx.businessProject.create({
      data: {
        workspaceId: input.workspaceId,
        name: input.name,
        description: input.description ?? null,
        objective: input.objective ?? null,
        startDate: input.startDate ?? null,
        endDate: input.endDate ?? null,
        budget: input.budget ?? null,
        ownerUserId: input.ownerUserId ?? null,
      },
    });
    return { kind: "OK" as const, project };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
}

export async function createTaskWithWorkspaceAuthorization(
  userId: string,
  input: {
    projectId: string;
    title: string;
    description?: string | null;
    priority: "LOW" | "MEDIUM" | "HIGH" | "URGENT";
    assigneeId?: string | null;
    dueDate?: Date | null;
  }
) {
  return prisma.$transaction(async (tx) => {
    const project = await tx.businessProject.findUnique({
      where: { id: input.projectId },
      select: { id: true, workspaceId: true },
    });
    if (!project) return { kind: "NOT_FOUND" as const };

    const workspace = await lockWorkspace(tx, project.workspaceId);
    if (!workspace) return { kind: "NOT_FOUND" as const };

    const access = await readAccess(tx, userId, project.workspaceId);
    if (!access) return { kind: "NOT_FOUND" as const };
    if (!canManageProjects(access.role)) return { kind: "FORBIDDEN" as const };

    if (input.assigneeId) {
      const isMember = await tx.businessWorkspaceMember.findUnique({
        where: { workspaceId_userId: { workspaceId: project.workspaceId, userId: input.assigneeId } },
        select: { id: true },
      });
      if (!isMember && workspace.ownerId !== input.assigneeId) {
        return { kind: "INVALID_ASSIGNEE" as const };
      }
    }

    const task = await tx.businessTask.create({
      data: {
        projectId: project.id,
        title: input.title,
        description: input.description ?? null,
        priority: input.priority,
        assigneeId: input.assigneeId ?? null,
        dueDate: input.dueDate ?? null,
      },
    });
    return { kind: "OK" as const, task };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
}
