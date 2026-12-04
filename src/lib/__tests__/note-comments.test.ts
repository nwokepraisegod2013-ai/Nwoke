import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma", () => ({
  prisma: {
    $transaction: vi.fn(),
    noteComment: {
      findMany: vi.fn(),
    },
  },
}));

import { prisma } from "@/lib/prisma";
import {
  createCommentInput,
  updateCommentInput,
  createNoteComment,
  listNoteComments,
  updateNoteComment,
  deleteNoteComment,
  listSharedNoteComments,
  createSharedNoteComment,
  updateSharedNoteComment,
  deleteSharedNoteComment,
} from "@/lib/note-comments";

const comment = {
  id: "comment1",
  content: "Original comment",
  editedAt: null,
  createdAt: new Date("2026-12-01T10:00:00.000Z"),
  parentId: null,
  author: {
    id: "author1",
    name: "Test Author",
    imageUrl: null,
  },
};

const tx = {
  noteComment: {
    findFirst: vi.fn(),
    findMany: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  },
  noteShare: {
    findUnique: vi.fn(),
    findFirst: vi.fn(),
  },
  activity: {
    create: vi.fn(),
  },
  $queryRaw: vi.fn(),
};

function useTransactionMock() {
  vi.mocked(prisma.$transaction).mockImplementation(
    ((callback: (transaction: typeof tx) => unknown) =>
      callback(tx)) as never
  );
}

function useActiveShareMock() {
  tx.noteShare.findUnique.mockResolvedValue({ noteId: "note1" });
  tx.$queryRaw
    .mockResolvedValueOnce([{ id: "note1", ownerId: "owner1" }])
    .mockResolvedValueOnce([{ id: "share1" }]);
  tx.noteShare.findFirst.mockResolvedValue({ noteId: "note1" });
}

beforeEach(() => {
  vi.clearAllMocks();

  tx.noteComment.findFirst.mockResolvedValue({
    id: "comment1",
    authorId: "author1",
  });
  tx.noteComment.findMany.mockResolvedValue([comment]);
  vi.mocked(prisma.noteComment.findMany).mockResolvedValue([comment] as never);
  tx.noteComment.create.mockResolvedValue(comment);
  tx.noteComment.update.mockResolvedValue({
    ...comment,
    content: "Updated comment",
  });
  tx.noteComment.delete.mockResolvedValue(comment);
  tx.activity.create.mockResolvedValue({});
  tx.noteShare.findUnique.mockResolvedValue({ noteId: "note1" });
  tx.noteShare.findFirst.mockResolvedValue({ noteId: "note1" });
  tx.$queryRaw.mockResolvedValue([{ id: "note1" }]);
  useTransactionMock();
});

describe("comment input validation", () => {
  it("trims valid comment content", () => {
    expect(
      createCommentInput.parse({ content: "  Hello  " }).content
    ).toBe("Hello");
  });

  it("rejects empty or whitespace-only comments", () => {
    expect(createCommentInput.safeParse({ content: "" }).success).toBe(false);
    expect(createCommentInput.safeParse({ content: "   " }).success).toBe(false);
  });

  it("rejects comments longer than 5000 characters", () => {
    expect(
      createCommentInput.safeParse({ content: "a".repeat(5001) }).success
    ).toBe(false);
  });

  it("rejects unexpected input properties", () => {
    expect(
      updateCommentInput.safeParse({
        content: "Hello",
        authorId: "attacker",
      }).success
    ).toBe(false);
  });
});

describe("private note comments", () => {
  it("returns comments in chronological order after querying the latest 100", async () => {
    const older = { ...comment, id: "older" };
    const newer = { ...comment, id: "newer" };

    vi.mocked(prisma.noteComment.findMany).mockResolvedValue([newer, older] as never);

    const result = await listNoteComments("note1");

    expect(result.map((item) => item.id)).toEqual(["older", "newer"]);
    expect(prisma.noteComment.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { noteId: "note1" },
        take: 100,
      })
    );
  });

  it("rejects replies to missing or nested comments", async () => {
    tx.noteComment.findFirst.mockResolvedValue(null);

    const result = await createNoteComment("note1", "author1", {
      content: "Reply",
      parentId: "parent123",
    });

    expect(result.status).toBe("invalid_parent");
    expect(tx.noteComment.create).not.toHaveBeenCalled();
    expect(tx.activity.create).not.toHaveBeenCalled();
  });

  it("rejects comment creation when the parent note is unavailable", async () => {
    tx.$queryRaw.mockResolvedValueOnce([]);

    const result = await createNoteComment("note1", "author1", {
      content: "Hello",
    });

    expect(result.status).toBe("note_not_found");
    expect(tx.noteComment.create).not.toHaveBeenCalled();
    expect(tx.activity.create).not.toHaveBeenCalled();
  });

  it("rejects comment updates when the parent note is unavailable", async () => {
    tx.$queryRaw.mockResolvedValueOnce([]);

    const result = await updateNoteComment(
      "note1",
      "comment1",
      "author1",
      false,
      "Changed"
    );

    expect(result.status).toBe("note_not_found");
    expect(tx.noteComment.findFirst).not.toHaveBeenCalled();
    expect(tx.noteComment.update).not.toHaveBeenCalled();
  });

  it("rejects comment deletion when the parent note is unavailable", async () => {
    tx.$queryRaw.mockResolvedValueOnce([]);

    const result = await deleteNoteComment(
      "note1",
      "comment1",
      "author1",
      false
    );

    expect(result.status).toBe("note_not_found");
    expect(tx.noteComment.findFirst).not.toHaveBeenCalled();
    expect(tx.noteComment.delete).not.toHaveBeenCalled();
  });

  it("creates a comment and activity in the same transaction", async () => {
    const result = await createNoteComment("note1", "author1", {
      content: "Hello",
    });

    expect(result.status).toBe("created");
    expect(tx.noteComment.create).toHaveBeenCalled();
    expect(tx.activity.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          userId: "author1",
          type: "NOTE_COMMENTED",
        }),
      })
    );
  });

  it("prevents a non-owner from editing another user's comment", async () => {
    const result = await updateNoteComment(
      "note1",
      "comment1",
      "different-user",
      false,
      "Changed"
    );

    expect(result.status).toBe("forbidden");
    expect(tx.noteComment.update).not.toHaveBeenCalled();
  });

  it("allows the note owner to moderate another user's comment", async () => {
    const result = await updateNoteComment(
      "note1",
      "comment1",
      "owner1",
      true,
      "Moderated"
    );

    expect(result.status).toBe("updated");
    expect(tx.noteComment.update).toHaveBeenCalled();
  });

  it("prevents a non-owner from deleting another user's comment", async () => {
    const result = await deleteNoteComment(
      "note1",
      "comment1",
      "different-user",
      false
    );

    expect(result.status).toBe("forbidden");
    expect(tx.noteComment.delete).not.toHaveBeenCalled();
  });
});

describe("shared note comments", () => {
  it("rejects malformed share tokens before querying the database", async () => {
    const result = await listSharedNoteComments("invalid-token");

    expect(result.status).toBe("unavailable");
    expect(tx.noteShare.findUnique).not.toHaveBeenCalled();
  });

  it("rejects a revoked or expired share when active-share validation fails", async () => {
    tx.noteShare.findFirst.mockResolvedValue(null);

    const result = await listSharedNoteComments("a".repeat(64));

    expect(result.status).toBe("unavailable");
    expect(tx.noteComment.findMany).not.toHaveBeenCalled();
  });

  it("returns comments and the note owner for an active share", async () => {
    useActiveShareMock();

    const result = await listSharedNoteComments("a".repeat(64));

    expect(result.status).toBe("ok");

    if (result.status === "ok") {
      expect(result.ownerId).toBe("owner1");
      expect(result.comments).toHaveLength(1);
    }
  });

  it("prevents shared participants from editing another participant's comment", async () => {
    useActiveShareMock();

    const result = await updateSharedNoteComment(
      "a".repeat(64),
      "comment1",
      "different-user",
      "Unauthorized change"
    );

    expect(result.status).toBe("forbidden");
    expect(tx.noteComment.update).not.toHaveBeenCalled();
  });

  it("allows the note owner to moderate a shared participant's comment", async () => {
    useActiveShareMock();

    const result = await updateSharedNoteComment(
      "a".repeat(64),
      "comment1",
      "owner1",
      "Owner moderation"
    );

    expect(result.status).toBe("updated");
    expect(tx.noteComment.update).toHaveBeenCalled();
  });

  it("prevents shared participants from deleting another participant's comment", async () => {
    useActiveShareMock();

    const result = await deleteSharedNoteComment(
      "a".repeat(64),
      "comment1",
      "different-user"
    );

    expect(result.status).toBe("forbidden");
    expect(tx.noteComment.delete).not.toHaveBeenCalled();
  });

  it("rejects shared replies when the parent belongs to another note", async () => {
    useActiveShareMock();
    tx.noteComment.findFirst.mockResolvedValue(null);

    const result = await createSharedNoteComment(
      "a".repeat(64),
      "author1",
      {
        content: "Reply",
        parentId: "parent123",
      }
    );

    expect(result.status).toBe("invalid_parent");
    expect(tx.noteComment.create).not.toHaveBeenCalled();
  });
});