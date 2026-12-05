import { beforeEach, describe, expect, it, vi } from "vitest";
import { Prisma } from "@prisma/client";

vi.mock("@/lib/prisma", () => ({
  prisma: {
    $transaction: vi.fn(),
  },
}));

vi.mock("@/lib/business-access", () => ({
  withBusinessWorkspaceLock: vi.fn(),
}));

vi.mock("@/lib/finance-scope", () => ({
  resolveFinanceScopeInTransaction: vi.fn(),
}));

import { prisma } from "@/lib/prisma";
import { withBusinessWorkspaceLock } from "@/lib/business-access";
import { resolveFinanceScopeInTransaction } from "@/lib/finance-scope";
import { withFinanceWriteScope } from "@/lib/finance-write";

const tx = {};

const personalScope = {
  ownerId: "user1",
  workspaceId: null,
  canManage: true,
};

const businessScope = {
  ownerId: "owner1",
  workspaceId: "workspace1",
  canManage: true,
};

function usePersonalTransactionMock() {
  vi.mocked(prisma.$transaction).mockImplementation(
    (async (callback: (transaction: typeof tx) => Promise<unknown>) =>
      callback(tx)) as never
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  usePersonalTransactionMock();
});

describe("Finance write authorization", () => {
  it("executes a personal Finance mutation inside a transaction", async () => {
    vi.mocked(resolveFinanceScopeInTransaction).mockResolvedValue(
      personalScope
    );

    const operation = vi.fn().mockResolvedValue("created");

    const result = await withFinanceWriteScope(
      "user1",
      null,
      operation
    );

    expect(result).toEqual({
      status: "ok",
      scope: personalScope,
      value: "created",
    });

    expect(prisma.$transaction).toHaveBeenCalledOnce();
    expect(operation).toHaveBeenCalledOnce();
  });

  it("does not execute a mutation when the Finance scope is missing", async () => {
    vi.mocked(resolveFinanceScopeInTransaction).mockResolvedValue(null);

    const operation = vi.fn();

    const result = await withFinanceWriteScope(
      "stranger",
      null,
      operation
    );

    expect(result).toEqual({ status: "not-found" });
    expect(operation).not.toHaveBeenCalled();
  });

  it("blocks users who can view Finance but cannot manage it", async () => {
    vi.mocked(resolveFinanceScopeInTransaction).mockResolvedValue({
      ownerId: "owner1",
      workspaceId: "workspace1",
      canManage: false,
    });

    vi.mocked(withBusinessWorkspaceLock).mockImplementation(
      (async (
        _workspaceId: string,
        callback: (
          transaction: Prisma.TransactionClient
        ) => Promise<unknown>
      ) => ({
        locked: true,
        value: await callback(tx as Prisma.TransactionClient),
      })) as never
    );

    const operation = vi.fn();

    const result = await withFinanceWriteScope(
      "manager1",
      "workspace1",
      operation
    );

    expect(result).toEqual({ status: "forbidden" });
    expect(operation).not.toHaveBeenCalled();
  });

  it("executes an authorized business Finance mutation after workspace locking", async () => {
    vi.mocked(resolveFinanceScopeInTransaction).mockResolvedValue(
      businessScope
    );

    vi.mocked(withBusinessWorkspaceLock).mockImplementation(
      (async (
        _workspaceId: string,
        callback: (
          transaction: Prisma.TransactionClient
        ) => Promise<unknown>
      ) => ({
        locked: true,
        value: await callback(tx as Prisma.TransactionClient),
      })) as never
    );

    const operation = vi.fn().mockResolvedValue("updated");

    const result = await withFinanceWriteScope(
      "owner1",
      "workspace1",
      operation
    );

    expect(result).toEqual({
      status: "ok",
      scope: businessScope,
      value: "updated",
    });

    expect(withBusinessWorkspaceLock).toHaveBeenCalledOnce();
    expect(withBusinessWorkspaceLock).toHaveBeenCalledWith(
      "workspace1",
      expect.any(Function)
    );
    expect(operation).toHaveBeenCalledOnce();
  });

  it("does not execute a business mutation when the workspace cannot be locked", async () => {
    vi.mocked(withBusinessWorkspaceLock).mockResolvedValue({
      locked: false,
    } as never);

    const operation = vi.fn();

    const result = await withFinanceWriteScope(
      "owner1",
      "missing-workspace",
      operation
    );

    expect(result).toEqual({ status: "not-found" });
    expect(resolveFinanceScopeInTransaction).not.toHaveBeenCalled();
    expect(operation).not.toHaveBeenCalled();
  });
});
