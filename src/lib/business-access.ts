import { BusinessWorkspaceRole, Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";

export type BusinessAccessRole = BusinessWorkspaceRole | "OWNER";

export type BusinessWorkspaceAccess = {
  workspaceId: string;
  role: BusinessAccessRole;
  isOwner: boolean;
  canView: boolean;
  canEditWorkspace: boolean;
  canManageProjects: boolean;
  canManageTasks: boolean;
  canManageMembers: boolean;
  canDeleteWorkspace: boolean;
};

type WorkspaceAccessRecord = {
  id: string;
  ownerId: string;
  members: Array<{ role: BusinessWorkspaceRole }>;
};

export function buildBusinessWorkspaceAccess(
  workspace: WorkspaceAccessRecord | null,
  userId: string
): BusinessWorkspaceAccess | null {
  if (!workspace) return null;

  const isOwner = workspace.ownerId === userId;
  const membershipRole = workspace.members[0]?.role;

  if (!isOwner && !membershipRole) return null;

  const role: BusinessAccessRole = isOwner ? "OWNER" : membershipRole!;
  const isAdmin = role === "ADMIN";
  const isManager = role === "MANAGER";

  return {
    workspaceId: workspace.id,
    role,
    isOwner,
    canView: true,
    canEditWorkspace: isOwner || isAdmin,
    canManageProjects: isOwner || isAdmin || isManager,
    canManageTasks: isOwner || isAdmin || isManager,
    canManageMembers: isOwner || isAdmin,
    canDeleteWorkspace: isOwner,
  };
}

export async function getBusinessWorkspaceAccessInTransaction(
  tx: Prisma.TransactionClient,
  userId: string,
  workspaceId: string
): Promise<BusinessWorkspaceAccess | null> {
  const workspace = await tx.businessWorkspace.findUnique({
    where: { id: workspaceId },
    select: {
      id: true,
      ownerId: true,
      members: {
        where: { userId },
        select: { role: true },
        take: 1,
      },
    },
  });

  return buildBusinessWorkspaceAccess(workspace, userId);
}

/**
 * Serializes workspace mutations that follow the same locking convention.
 * Call this before reading membership or any project/task resource that
 * will be changed in the transaction.
 */
export async function lockBusinessWorkspace(
  tx: Prisma.TransactionClient,
  workspaceId: string
): Promise<boolean> {
  const rows = await tx.$queryRaw<Array<{ id: string }>>`
    SELECT "id"
    FROM "BusinessWorkspace"
    WHERE "id" = ${workspaceId}
    FOR UPDATE
  `;

  return rows.length > 0;
}

export async function withBusinessWorkspaceLock<T>(
  workspaceId: string,
  operation: (tx: Prisma.TransactionClient) => Promise<T>
): Promise<{ locked: true; value: T } | { locked: false }> {
  return prisma.$transaction(async (tx) => {
    const locked = await lockBusinessWorkspace(tx, workspaceId);

    if (!locked) {
      return { locked: false };
    }

    const value = await operation(tx);
    return { locked: true, value };
  });
}

/**
 * Compatibility wrapper for existing read-only callers.
 * Mutating routes should use withBusinessWorkspaceLock instead.
 */
export async function getBusinessWorkspaceAccess(
  userId: string,
  workspaceId: string
): Promise<BusinessWorkspaceAccess | null> {
  return prisma.$transaction((tx) =>
    getBusinessWorkspaceAccessInTransaction(tx, userId, workspaceId)
  );
}

export function canAssignWorkspaceRole(
  actorRole: BusinessAccessRole,
  targetRole: BusinessWorkspaceRole
): boolean {
  if (actorRole === "OWNER") return true;
  if (actorRole === "ADMIN") {
    return targetRole === "MANAGER" || targetRole === "MEMBER";
  }
  return false;
}

export function canManageWorkspaceMember(
  actorRole: BusinessAccessRole,
  targetRole: BusinessWorkspaceRole
): boolean {
  if (actorRole === "OWNER") return true;
  if (actorRole === "ADMIN") return targetRole !== "ADMIN";
  return false;
}