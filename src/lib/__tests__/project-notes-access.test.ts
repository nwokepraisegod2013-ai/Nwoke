import { describe, expect, it } from "vitest";
import { BusinessWorkspaceRole } from "@prisma/client";
import { buildBusinessWorkspaceAccess } from "@/lib/business-access";
import { buildProjectNoteAccess } from "@/lib/project-notes-access";

const workspace = {
  id: "workspace1",
  ownerId: "owner1",
  members: [] as Array<{ role: BusinessWorkspaceRole }>,
};

function accessFor(
  userId: string,
  role?: BusinessWorkspaceRole
) {
  return buildBusinessWorkspaceAccess(
    {
      ...workspace,
      members: role ? [{ role }] : [],
    },
    userId
  );
}

describe("project note permissions", () => {
  it("allows workspace owners to view and manage project notes", () => {
    expect(buildProjectNoteAccess(accessFor("owner1"))).toMatchObject({
      workspaceId: "workspace1",
      role: "OWNER",
      canView: true,
      canManage: true,
    });
  });

  it("allows administrators to view and manage project notes", () => {
    expect(
      buildProjectNoteAccess(
        accessFor("admin1", BusinessWorkspaceRole.ADMIN)
      )
    ).toMatchObject({
      role: "ADMIN",
      canView: true,
      canManage: true,
    });
  });

  it("allows managers to view and manage project notes", () => {
    expect(
      buildProjectNoteAccess(
        accessFor("manager1", BusinessWorkspaceRole.MANAGER)
      )
    ).toMatchObject({
      role: "MANAGER",
      canView: true,
      canManage: true,
    });
  });

  it("allows members to view project notes without managing them", () => {
    expect(
      buildProjectNoteAccess(
        accessFor("member1", BusinessWorkspaceRole.MEMBER)
      )
    ).toMatchObject({
      role: "MEMBER",
      canView: true,
      canManage: false,
    });
  });

  it("denies users who are not workspace members", () => {
    expect(buildProjectNoteAccess(accessFor("stranger"))).toBeNull();
  });

  it("denies null workspace access", () => {
    expect(buildProjectNoteAccess(null)).toBeNull();
  });
});