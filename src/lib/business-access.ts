import { BusinessWorkspaceRole } from "@prisma/client";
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

export async function getBusinessWorkspaceAccess(
  userId: string,
  workspaceId: string
): Promise<BusinessWorkspaceAccess | null> {
  const workspace = await prisma.businessWorkspace.findUnique({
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

  if (!workspace) {
    return null;
  }

  const isOwner = workspace.ownerId === userId;
  const membershipRole = workspace.members[0]?.role;

  if (!isOwner && !membershipRole) {
    return null;
  }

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

export function canAssignWorkspaceRole(
  actorRole: BusinessAccessRole,
  targetRole: BusinessWorkspaceRole
): boolean {
  if (actorRole === "OWNER") {
    return true;
  }

  if (actorRole === "ADMIN") {
    return targetRole === "MANAGER" || targetRole === "MEMBER";
  }

  return false;
}

export function canManageWorkspaceMember(
  actorRole: BusinessAccessRole,
  targetRole: BusinessWorkspaceRole
): boolean {
  if (actorRole === "OWNER") {
    return true;
  }

  if (actorRole === "ADMIN") {
    return targetRole !== "ADMIN";
  }

  return false;
}