export type NoteDraftSnapshot = {
  title: string;
  content: Record<string, unknown>;
  plainText: string;
};

export type NoteDraft = NoteDraftSnapshot & {
  noteId: string;
  baseUpdatedAt: string;
  savedAt: string;
};

export function getNoteDraftKey(noteId: string): string {
  return `nwoke:note-draft:${noteId}`;
}

export function createNoteDraft(
  noteId: string,
  snapshot: NoteDraftSnapshot,
  baseUpdatedAt: string,
  savedAt = new Date().toISOString()
): NoteDraft {
  return {
    noteId,
    title: snapshot.title,
    content: snapshot.content,
    plainText: snapshot.plainText,
    baseUpdatedAt,
    savedAt,
  };
}

export function parseNoteDraft(
  raw: string | null,
  expectedNoteId: string
): NoteDraft | null {
  if (!raw) return null;

  try {
    const value: unknown = JSON.parse(raw);

    if (
      typeof value !== "object" ||
      value === null ||
      Array.isArray(value)
    ) {
      return null;
    }

    const draft = value as Record<string, unknown>;

    if (
      draft.noteId !== expectedNoteId ||
      typeof draft.title !== "string" ||
      draft.title.trim().length === 0 ||
      typeof draft.content !== "object" ||
      draft.content === null ||
      Array.isArray(draft.content) ||
      typeof draft.plainText !== "string" ||
      typeof draft.baseUpdatedAt !== "string" ||
      typeof draft.savedAt !== "string" ||
      Number.isNaN(Date.parse(draft.baseUpdatedAt)) ||
      Number.isNaN(Date.parse(draft.savedAt))
    ) {
      return null;
    }

    return draft as NoteDraft;
  } catch {
    return null;
  }
}

export function noteSnapshotsMatch(
  first: NoteDraftSnapshot,
  second: NoteDraftSnapshot
): boolean {
  return (
    first.title === second.title &&
    first.plainText === second.plainText &&
    JSON.stringify(first.content) === JSON.stringify(second.content)
  );
}

/**
 * Network failures and temporary server responses may be retried.
 * Client errors, authorization failures and conflicts must not be retried.
 */
export function isRetryableSaveFailure(
  status: number | null
): boolean {
  if (status === null) return true;

  return status === 408 || status === 429 || status >= 500;
}

/**
 * retryNumber is one-based: the first retry waits 500ms.
 * The delay is capped at eight seconds.
 */
export function getSaveRetryDelay(retryNumber: number): number {
  const safeRetryNumber = Math.max(1, Math.floor(retryNumber));

  return Math.min(
    500 * 2 ** (safeRetryNumber - 1),
    8_000
  );
}

// Browser storage is injected so these functions remain testable without a DOM.
export function readNoteDraft(
  storage: Pick<Storage, "getItem">,
  noteId: string
): NoteDraft | null {
  try {
    return parseNoteDraft(storage.getItem(getNoteDraftKey(noteId)), noteId);
  } catch {
    return null;
  }
}

export function writeNoteDraft(
  storage: Pick<Storage, "setItem">,
  draft: NoteDraft
): boolean {
  try {
    storage.setItem(getNoteDraftKey(draft.noteId), JSON.stringify(draft));
    return true;
  } catch {
    return false;
  }
}

/**
 * Removes a draft only when it still represents the snapshot just saved.
 * A newer draft written during an in-flight request is preserved.
 */
export function removeNoteDraftIfMatches(
  storage: Pick<Storage, "getItem" | "removeItem">,
  noteId: string,
  savedSnapshot: NoteDraftSnapshot
): boolean {
  try {
    const key = getNoteDraftKey(noteId);
    const current = parseNoteDraft(storage.getItem(key), noteId);

    if (!current || !noteSnapshotsMatch(current, savedSnapshot)) {
      return false;
    }

    storage.removeItem(key);
    return true;
  } catch {
    return false;
  }
}
