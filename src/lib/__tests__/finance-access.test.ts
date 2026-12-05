import { beforeEach, describe, expect, it, vi } from "vitest";
import { BusinessWorkspaceRole, Prisma } from "@prisma/client";

vi.mock("@/lib/prisma", () => ({
  prisma: {
    businessWorkspace: {
      findUnique: vi.fn(),
    },
  },
}));

import {
  buildFinanceWorkspaceAccess,
  getFinanceWorkspaceAccessInTransaction,
} from "@/lib/finance-access";
import { resolveFinanceScopeInTransaction } from "@/lib/finance-scope";

const tx = {
  businessWorkspace: {
    findUnique: vi.fn(),
  },
};

const workspace = {
  id: "workspace1",
  ownerId: "owner1",
  members: [] as Array<{ role: BusinessWorkspaceRole }>,
};

beforeEach(() => {
  vi.clearAllMocks();
  tx.businessWorkspace.findUnique.mockResolvedValue(workspace);
});

describe("Finance workspace permission mapping", () => {
  it("allows the workspace owner to view and manage Finance", () => {
    const result = buildFinanceWorkspaceAccess(workspace, "owner1");

    expect(result).toMatchObject({
      workspaceId: "workspace1",
      workspaceOwnerId: "owner1",
      role: "OWNER",
      canViewFinance: true,
      canManageFinance: true,
    });
  });

  it("allows administrators to view and manage Finance", () => {
    const result = buildFinanceWorkspaceAccess(
      {
        ...workspace,
        members: [{ role: BusinessWorkspaceRole.ADMIN }],
      },
      "admin1"
    );

    expect(result).toMatchObject({
      role: "ADMIN",
      canViewFinance: true,
      canManageFinance: true,
    });
  });

  it("allows managers to view Finance but not manage it", () => {
    const result = buildFinanceWorkspaceAccess(
      {
        ...workspace,
        members: [{ role: BusinessWorkspaceRole.MANAGER }],
      },
      "manager1"
    );

    expect(result).toMatchObject({
      role: "MANAGER",
      canViewFinance: true,
      canManageFinance: false,
    });
  });

  it("allows members to view Finance but not manage it", () => {
    const result = buildFinanceWorkspaceAccess(
      {
        ...workspace,
        members: [{ role: BusinessWorkspaceRole.MEMBER }],
      },
      "member1"
    );

    expect(result).toMatchObject({
      role: "MEMBER",
      canViewFinance: true,
      canManageFinance: false,
    });
  });

  it("denies users who are not workspace owners or members", () => {
    expect(
      buildFinanceWorkspaceAccess(workspace, "stranger")
    ).toBeNull();
  });

  it("denies access when the workspace does not exist", () => {
    expect(buildFinanceWorkspaceAccess(null, "stranger")).toBeNull();
  });
});

describe("Transaction-scoped Finance authorization", () => {
  it("reads workspace membership through the supplied transaction", async () => {
    tx.businessWorkspace.findUnique.mockResolvedValue({
      ...workspace,
      members: [{ role: BusinessWorkspaceRole.MANAGER }],
    });

    const result = await getFinanceWorkspaceAccessInTransaction(
      tx as unknown as Prisma.TransactionClient,
      "manager1",
      "workspace1"
    );

    expect(result).toMatchObject({
      role: "MANAGER",
      canViewFinance: true,
      canManageFinance: false,
    });

    expect(tx.businessWorkspace.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "workspace1" },
      })
    );
  });

  it("resolves personal Finance to the current user without workspace access", async () => {
    const result = await resolveFinanceScopeInTransaction(
      tx as unknown as Prisma.TransactionClient,
      "user1",
      null
    );

    expect(result).toEqual({
      ownerId: "user1",
      workspaceId: null,
      canManage: true,
    });

    expect(tx.businessWorkspace.findUnique).not.toHaveBeenCalled();
  });

  it("resolves business Finance ownership to the workspace owner", async () => {
    tx.businessWorkspace.findUnique.mockResolvedValue({
      ...workspace,
      members: [{ role: BusinessWorkspaceRole.MANAGER }],
    });

    const result = await resolveFinanceScopeInTransaction(
      tx as unknown as Prisma.TransactionClient,
      "manager1",
      "workspace1"
    );

    expect(result).toEqual({
      ownerId: "owner1",
      workspaceId: "workspace1",
      canManage: false,
    });
  });

  it("denies Finance scope to non-members", async () => {
    const result = await resolveFinanceScopeInTransaction(
      tx as unknown as Prisma.TransactionClient,
      "stranger",
      "workspace1"
    );

    expect(result).toBeNull();
  });
});
