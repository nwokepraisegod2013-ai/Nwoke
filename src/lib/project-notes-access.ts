import type { BusinessAccessRole, BusinessWorkspaceAccess } from "@/lib/business-access";

export type ProjectNoteAccess = {
  workspaceId: string;
  role: BusinessAccessRole;
  canView: boolean;
  canManage: boolean;
};

/**
 * Derives project-note permissions from the existing workspace access model.
 * Project notes are visible to active workspace members. Only roles that
 * can manage projects may create, edit, or unlink project notes.
 */
export function buildProjectNoteAccess(
  workspaceAccess: BusinessWorkspaceAccess | null
): ProjectNoteAccess | null {
  if (!workspaceAccess || !workspaceAccess.canView) {
    return null;
  }

  return {
    workspaceId: workspaceAccess.workspaceId,
    role: workspaceAccess.role,
    canView: true,
    canManage: workspaceAccess.canManageProjects,
  };
}