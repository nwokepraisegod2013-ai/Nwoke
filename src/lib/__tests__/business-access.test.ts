import { beforeEach, describe, expect, it, vi } from "vitest";
import { BusinessWorkspaceRole, Prisma } from "@prisma/client";

vi.mock("@/lib/prisma", () => ({
  prisma: {
    $transaction: vi.fn(),
  },
}));

import { prisma } from "@/lib/prisma";
import {
  buildBusinessWorkspaceAccess,
  canAssignWorkspaceRole,
  canManageWorkspaceMember,
  getBusinessWorkspaceAccess,
  getBusinessWorkspaceAccessInTransaction,
  lockBusinessWorkspace,
  withBusinessWorkspaceLock,
} from "@/lib/business-access";

const tx = {
  businessWorkspace: {
    findUnique: vi.fn(),
  },
  $queryRaw: vi.fn(),
};

const workspace = {
  id: "workspace1",
  ownerId: "owner1",
  members: [] as Array<{ role: BusinessWorkspaceRole }>,
};

function useTransactionMock() {
  vi.mocked(prisma.$transaction).mockImplementation(
    ((callback: (transaction: typeof tx) => unknown) =>
      callback(tx)) as never
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  tx.businessWorkspace.findUnique.mockResolvedValue(workspace);
  tx.$queryRaw.mockResolvedValue([{ id: "workspace1" }]);
  useTransactionMock();
});

describe("workspace permission mapping", () => {
  it("grants owners all workspace permissions", () => {
    const result = buildBusinessWorkspaceAccess(workspace, "owner1");

    expect(result).toMatchObject({
      role: "OWNER",
      isOwner: true,
      canView: true,
      canEditWorkspace: true,
      canManageProjects: true,
      canManageTasks: true,
      canManageMembers: true,
      canDeleteWorkspace: true,
    });
  });

  it("preserves administrator permissions without allowing workspace deletion", () => {
    const result = buildBusinessWorkspaceAccess(
      {
        ...workspace,
        members: [{ role: BusinessWorkspaceRole.ADMIN }],
      },
      "admin1"
    );

    expect(result).toMatchObject({
      role: "ADMIN",
      isOwner: false,
      canView: true,
      canEditWorkspace: true,
      canManageProjects: true,
      canManageTasks: true,
      canManageMembers: true,
      canDeleteWorkspace: false,
    });
  });

  it("allows managers to manage projects and tasks but not members", () => {
    const result = buildBusinessWorkspaceAccess(
      {
        ...workspace,
        members: [{ role: BusinessWorkspaceRole.MANAGER }],
      },
      "manager1"
    );

    expect(result).toMatchObject({
      role: "MANAGER",
      canView: true,
      canEditWorkspace: false,
      canManageProjects: true,
      canManageTasks: true,
      canManageMembers: false,
      canDeleteWorkspace: false,
    });
  });

  it("limits members to viewing the workspace", () => {
    const result = buildBusinessWorkspaceAccess(
      {
        ...workspace,
        members: [{ role: BusinessWorkspaceRole.MEMBER }],
      },
      "member1"
    );

    expect(result).toMatchObject({
      role: "MEMBER",
      canView: true,
      canEditWorkspace: false,
      canManageProjects: false,
      canManageTasks: false,
      canManageMembers: false,
      canDeleteWorkspace: false,
    });
  });

  it("denies users who are neither owner nor member", () => {
    expect(buildBusinessWorkspaceAccess(workspace, "stranger")).toBeNull();
    expect(buildBusinessWorkspaceAccess(null, "stranger")).toBeNull();
  });
});

describe("workspace role delegation", () => {
  it("allows owners to assign every workspace role", () => {
    expect(
      canAssignWorkspaceRole("OWNER", BusinessWorkspaceRole.ADMIN)
    ).toBe(true);
    expect(
      canAssignWorkspaceRole("OWNER", BusinessWorkspaceRole.MANAGER)
    ).toBe(true);
    expect(
      canAssignWorkspaceRole("OWNER", BusinessWorkspaceRole.MEMBER)
    ).toBe(true);
  });

  it("restricts administrators to assigning manager and member roles", () => {
    expect(
      canAssignWorkspaceRole("ADMIN", BusinessWorkspaceRole.ADMIN)
    ).toBe(false);
    expect(
      canAssignWorkspaceRole("ADMIN", BusinessWorkspaceRole.MANAGER)
    ).toBe(true);
    expect(
      canAssignWorkspaceRole("ADMIN", BusinessWorkspaceRole.MEMBER)
    ).toBe(true);
  });

  it("prevents administrators from managing other administrators", () => {
    expect(
      canManageWorkspaceMember("ADMIN", BusinessWorkspaceRole.ADMIN)
    ).toBe(false);
    expect(
      canManageWorkspaceMember("ADMIN", BusinessWorkspaceRole.MANAGER)
    ).toBe(true);
    expect(
      canManageWorkspaceMember("OWNER", BusinessWorkspaceRole.ADMIN)
    ).toBe(true);
  });
});

describe("transaction-scoped workspace access", () => {
  it("queries membership through the supplied transaction", async () => {
    tx.businessWorkspace.findUnique.mockResolvedValue({
      ...workspace,
      members: [{ role: BusinessWorkspaceRole.MANAGER }],
    });

    const result = await getBusinessWorkspaceAccessInTransaction(
      tx as unknown as Prisma.TransactionClient,
      "manager1",
      "workspace1"
    );

    expect(result?.role).toBe("MANAGER");
    expect(tx.businessWorkspace.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "workspace1" },
      })
    );
  });

  it("returns null when the workspace does not exist", async () => {
    tx.businessWorkspace.findUnique.mockResolvedValue(null);

    const result = await getBusinessWorkspaceAccessInTransaction(
      tx as unknown as Prisma.TransactionClient,
      "user1",
      "workspace1"
    );

    expect(result).toBeNull();
  });

  it("keeps the compatibility access function inside a Prisma transaction", async () => {
    const result = await getBusinessWorkspaceAccess("owner1", "workspace1");

    expect(result?.role).toBe("OWNER");
    expect(prisma.$transaction).toHaveBeenCalledOnce();
    expect(tx.businessWorkspace.findUnique).toHaveBeenCalled();
  });
});

describe("workspace row locking", () => {
  it("uses a PostgreSQL FOR UPDATE lock for the requested workspace", async () => {
    const result = await lockBusinessWorkspace(
      tx as unknown as Prisma.TransactionClient,
      "workspace1"
    );

    expect(result).toBe(true);
    expect(tx.$queryRaw).toHaveBeenCalledOnce();
  });

  it("reports a missing workspace when no row can be locked", async () => {
    tx.$queryRaw.mockResolvedValue([]);

    const result = await lockBusinessWorkspace(
      tx as unknown as Prisma.TransactionClient,
      "missing"
    );

    expect(result).toBe(false);
  });

  it("does not run the mutation callback when the workspace is missing", async () => {
    tx.$queryRaw.mockResolvedValue([]);
    const operation = vi.fn();

    const result = await withBusinessWorkspaceLock("missing", operation);

    expect(result).toEqual({ locked: false });
    expect(operation).not.toHaveBeenCalled();
  });

  it("runs the mutation callback after acquiring the workspace lock", async () => {
    const operation = vi.fn().mockResolvedValue("updated");

    const result = await withBusinessWorkspaceLock("workspace1", operation);

    expect(result).toEqual({ locked: true, value: "updated" });
    expect(tx.$queryRaw).toHaveBeenCalledOnce();
    expect(operation).toHaveBeenCalledOnce();
  });
});