import { describe, expect, it } from "vitest";
import {
  createNoteDraft,
  getNoteDraftKey,
  getSaveRetryDelay,
  isRetryableSaveFailure,
  noteSnapshotsMatch,
  parseNoteDraft,
  readNoteDraft,
  removeNoteDraftIfMatches,
  writeNoteDraft,
} from "@/lib/note-drafts";

const snapshot = {
  title: "Project notes",
  content: {
    type: "doc",
    content: [{ type: "paragraph" }],
  },
  plainText: "Project notes",
};

describe("note draft utilities", () => {
  it("creates a note-specific storage key", () => {
    expect(getNoteDraftKey("note123")).toBe(
      "nwoke:note-draft:note123"
    );
  });

  it("creates and parses a valid draft", () => {
    const draft = createNoteDraft(
      "note123",
      snapshot,
      "2026-12-05T10:00:00.000Z",
      "2026-12-05T10:05:00.000Z"
    );

    expect(
      parseNoteDraft(JSON.stringify(draft), "note123")
    ).toEqual(draft);
  });

  it("rejects a draft belonging to another note", () => {
    const draft = createNoteDraft(
      "note123",
      snapshot,
      "2026-12-05T10:00:00.000Z"
    );

    expect(
      parseNoteDraft(JSON.stringify(draft), "different-note")
    ).toBeNull();
  });

  it("rejects corrupt or malformed draft data", () => {
    expect(parseNoteDraft("{broken", "note123")).toBeNull();
    expect(parseNoteDraft(null, "note123")).toBeNull();
    expect(parseNoteDraft("null", "note123")).toBeNull();
    expect(
      parseNoteDraft(
        JSON.stringify({ noteId: "note123", title: "Missing fields" }),
        "note123"
      )
    ).toBeNull();
  });

  it("detects matching and changed snapshots", () => {
    expect(noteSnapshotsMatch(snapshot, { ...snapshot })).toBe(true);

    expect(
      noteSnapshotsMatch(snapshot, {
        ...snapshot,
        title: "Changed title",
      })
    ).toBe(false);

    expect(
      noteSnapshotsMatch(snapshot, {
        ...snapshot,
        plainText: "Changed content",
      })
    ).toBe(false);
  });

  it("allows retries for network failures and temporary responses", () => {
    expect(isRetryableSaveFailure(null)).toBe(true);
    expect(isRetryableSaveFailure(408)).toBe(true);
    expect(isRetryableSaveFailure(429)).toBe(true);
    expect(isRetryableSaveFailure(500)).toBe(true);
    expect(isRetryableSaveFailure(503)).toBe(true);
  });

  it("does not retry client errors or conflicts", () => {
    expect(isRetryableSaveFailure(400)).toBe(false);
    expect(isRetryableSaveFailure(401)).toBe(false);
    expect(isRetryableSaveFailure(403)).toBe(false);
    expect(isRetryableSaveFailure(404)).toBe(false);
    expect(isRetryableSaveFailure(409)).toBe(false);
    expect(isRetryableSaveFailure(422)).toBe(false);
  });

  it("uses bounded exponential retry delays", () => {
    expect(getSaveRetryDelay(1)).toBe(500);
    expect(getSaveRetryDelay(2)).toBe(1_000);
    expect(getSaveRetryDelay(3)).toBe(2_000);
    expect(getSaveRetryDelay(4)).toBe(4_000);
    expect(getSaveRetryDelay(5)).toBe(8_000);
    expect(getSaveRetryDelay(6)).toBe(8_000);
  });
});

describe("note draft storage operations", () => {
  function createMemoryStorage() {
    const values = new Map<string, string>();

    return {
      getItem(key: string) {
        return values.get(key) ?? null;
      },
      setItem(key: string, value: string) {
        values.set(key, value);
      },
      removeItem(key: string) {
        values.delete(key);
      },
    };
  }

  it("writes and reads a draft using its note-specific key", () => {
    const storage = createMemoryStorage();
    const draft = createNoteDraft(
      "note123",
      snapshot,
      "2026-12-05T10:00:00.000Z",
      "2026-12-05T10:05:00.000Z"
    );

    expect(writeNoteDraft(storage, draft)).toBe(true);
    expect(readNoteDraft(storage, "note123")).toEqual(draft);
    expect(readNoteDraft(storage, "another-note")).toBeNull();
  });

  it("removes a draft only when it matches the saved snapshot", () => {
    const storage = createMemoryStorage();
    const draft = createNoteDraft(
      "note123",
      snapshot,
      "2026-12-05T10:00:00.000Z"
    );

    writeNoteDraft(storage, draft);

    expect(
      removeNoteDraftIfMatches(storage, "note123", {
        ...snapshot,
        title: "Different title",
      })
    ).toBe(false);

    expect(readNoteDraft(storage, "note123")).toEqual(draft);

    expect(
      removeNoteDraftIfMatches(storage, "note123", snapshot)
    ).toBe(true);

    expect(readNoteDraft(storage, "note123")).toBeNull();
  });

  it("handles storage access failures without throwing", () => {
    const failingStorage = {
      getItem() {
        throw new Error("Storage unavailable");
      },
      setItem() {
        throw new Error("Storage quota exceeded");
      },
      removeItem() {
        throw new Error("Storage unavailable");
      },
    };

    const draft = createNoteDraft(
      "note123",
      snapshot,
      "2026-12-05T10:00:00.000Z"
    );

    expect(readNoteDraft(failingStorage, "note123")).toBeNull();
    expect(writeNoteDraft(failingStorage, draft)).toBe(false);
    expect(
      removeNoteDraftIfMatches(failingStorage, "note123", snapshot)
    ).toBe(false);
  });
});
