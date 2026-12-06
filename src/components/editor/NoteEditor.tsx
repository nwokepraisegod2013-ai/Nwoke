"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import ShareManager from "@/components/editor/ShareManager";
import NoteComments from "@/components/editor/NoteComments";
import {
  createNoteDraft,
  noteSnapshotsMatch,
  readNoteDraft,
  removeNoteDraftIfMatches,
  writeNoteDraft,
  getSaveRetryDelay,
  isRetryableSaveFailure,
  type NoteDraft,
} from "@/lib/note-drafts";
import { EditorContent, useEditor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Underline from "@tiptap/extension-underline";
import Highlight from "@tiptap/extension-highlight";
import Placeholder from "@tiptap/extension-placeholder";
import TaskList from "@tiptap/extension-task-list";
import TaskItem from "@tiptap/extension-task-item";
import {
  Bold, Italic, Underline as UnderlineIcon, List, ListOrdered,
  Quote, Code, Heading1, Heading2, Undo, Redo, Sparkles,
  Share2, Save, LoaderCircle, Highlighter, Search, WandSparkles,
  Star, Archive, Trash2, Folder, History
} from "lucide-react";

type NoteData = {
  id: string;
  title: string;
  content: Record<string, unknown>;
  plainText: string;
  updatedAt: string;
  isFavorite?: boolean;
  isArchived?: boolean;
  folderId?: string | null;
};

type FolderData = {
  id: string;
  name: string;
};


type VersionData = {
  id: string;
  title: string | null;
  content: Record<string, unknown>;
  plainText: string;
  createdAt: string;
};
type Action =
  | "Improve writing"
  | "Summarize"
  | "Explain"
  | "Continue writing"
  | "Generate ideas"
  | "Translate to French";

type MetadataUpdate = {
  isFavorite?: boolean;
  isArchived?: boolean;
  folderId?: string | null;
};

export default function NoteEditor({
  initialNote,
  projectContext,
}: {
  initialNote: NoteData;
  projectContext?: {
    projectId: string;
    projectName?: string;
    canManage: boolean;
  };
}) {
  const isProjectNote = Boolean(projectContext);
  const canEditContent = projectContext?.canManage ?? true;
  const projectNotesBase = projectContext
    ? `/api/business/projects/${projectContext.projectId}/notes/${initialNote.id}`
    : `/api/notes/${initialNote.id}`;
  const draftIdentity = projectContext
    ? `project:${projectContext.projectId}:${initialNote.id}`
    : initialNote.id;
  const router = useRouter();

  const [title, setTitle] = useState(initialNote.title);
  const latestTitleRef = useRef(initialNote.title);
  latestTitleRef.current = title;

  const [saveState, setSaveState] = useState("Saved");
  const [actionState, setActionState] = useState("");
  const [shareOpen, setShareOpen] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
  const [aiPrompt, setAiPrompt] = useState("");
  const [aiAnswer, setAiAnswer] = useState("");
  const [busy, setBusy] = useState(false);
  const [selection, setSelection] = useState("");
  const [folders, setFolders] = useState<FolderData[]>([]);
  const [isFavorite, setIsFavorite] = useState(
    initialNote.isFavorite ?? false
  );
  const [isArchived, setIsArchived] = useState(
    initialNote.isArchived ?? false
  );
  const [folderId, setFolderId] = useState<string>(
    initialNote.folderId ?? ""
  );
  const [versions, setVersions] = useState<VersionData[]>([]);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [restoringVersion, setRestoringVersion] = useState(false);
  const saveInFlightRef = useRef(false);
  const saveAgainRef = useRef(false);
  const isRestoringRef = useRef(false);
  const latestUpdatedAtRef = useRef(initialNote.updatedAt);
  const draftRecoveryInitializedRef = useRef(false);

  const [recoveryDraft, setRecoveryDraft] = useState<NoteDraft | null>(null);
  const [recoveryChecked, setRecoveryChecked] = useState(false);

  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      StarterKit,
      Underline,
      Highlight,
      TaskList,
      TaskItem.configure({ nested: true }),
      Placeholder.configure({
        placeholder: "Start writing your thoughts... Select text to explore AI actions.",
      }),
    ],
    content: initialNote.content,
    editorProps: {
      attributes: { class: "tiptap" },
    },
    onSelectionUpdate: ({ editor }) => {
      setSelection(
        editor.state.doc.textBetween(
          editor.state.selection.from,
          editor.state.selection.to,
          " "
        )
      );
    },
    onUpdate: () => { if (!isRestoringRef.current) setSaveState("Unsaved changes"); },
  });

  useEffect(() => {
    editor?.setEditable(canEditContent);
  }, [editor, canEditContent]);

  // Check for an unsaved local draft before allowing normal autosave.
  useEffect(() => {
    if (!editor || draftRecoveryInitializedRef.current) return;

    if (!canEditContent) {
      draftRecoveryInitializedRef.current = true;
      setRecoveryChecked(true);
      return;
    }

    draftRecoveryInitializedRef.current = true;

    try {
      const draft = readNoteDraft(window.localStorage, draftIdentity);

      if (!draft) {
        setRecoveryChecked(true);
        return;
      }

      const serverSnapshot = {
        title: initialNote.title,
        content: initialNote.content,
        plainText: initialNote.plainText,
      };

      if (noteSnapshotsMatch(draft, serverSnapshot)) {
        removeNoteDraftIfMatches(
          window.localStorage,
          draftIdentity,
          serverSnapshot
        );
        setRecoveryChecked(true);
        return;
      }

      setRecoveryDraft(draft);
    } catch {
      setRecoveryChecked(true);
    }
  }, [editor, initialNote, canEditContent, draftIdentity]);

  // Persist changed content locally while it is waiting to be saved.
  useEffect(() => {
    if (!editor || !recoveryChecked || !canEditContent) return;

    const shouldPersist = [
      "Unsaved changes",
      "Saving...",
      "Save failed",
      "Save failed â€” retry",
      "Conflict â€” draft preserved",
    ].includes(saveState);

    if (!shouldPersist) return;

    const timer = setTimeout(() => {
      const snapshot = {
        title,
        content: editor.getJSON(),
        plainText: editor.getText(),
      };

      const draft = createNoteDraft(
        draftIdentity,
        snapshot,
        latestUpdatedAtRef.current
      );

      try {
        const storage = window.localStorage;
        writeNoteDraft(storage, draft);
      } catch {
        // Storage may be unavailable; the network save can still proceed.
      }
    }, 250);

    return () => clearTimeout(timer);
  }, [editor, draftIdentity, recoveryChecked, saveState, title, canEditContent]);

  // Load the current user's folders.
  useEffect(() => {
    let active = true;

    async function loadFolders() {
      if (isProjectNote) return;
      try {
        const response = await fetch("/api/folders");
        if (!response.ok) return;

        const data = await response.json();

        if (active) {
          setFolders(data.folders ?? []);
        }
      } catch {
        if (active) setActionState("Could not load folders.");
      }
    }

    void loadFolders();

    return () => {
      active = false;
    };
  }, [isProjectNote]);

  // Save note content with optimistic concurrency and bounded retries.
  const save = useCallback(async () => {
    if (!editor || !recoveryChecked || !canEditContent) return;

    if (saveState === "Conflict â€” draft preserved") return;

    if (saveInFlightRef.current) {
      saveAgainRef.current = true;
      return;
    }

    saveInFlightRef.current = true;
    setSaveState("Saving...");

    const snapshot = {
      title: latestTitleRef.current,
      content: editor.getJSON(),
      plainText: editor.getText(),
    };

    // Preserve the exact snapshot before attempting network persistence.
    const localDraft = createNoteDraft(
      draftIdentity,
      snapshot,
      latestUpdatedAtRef.current
    );

    try {
      const storage = window.localStorage;
      writeNoteDraft(storage, localDraft);
    } catch {
      // Local recovery is best-effort; never block the server save.
    }

    let succeeded = false;
    let conflictDetected = false;

    try {
      for (let retryNumber = 0; retryNumber <= 5; retryNumber += 1) {
        let response: Response;

        try {
          response = await fetch(projectNotesBase, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              ...snapshot,
              expectedUpdatedAt: latestUpdatedAtRef.current,
            }),
          });
        } catch {
          if (retryNumber === 5) break;

          await new Promise((resolve) =>
            setTimeout(resolve, getSaveRetryDelay(retryNumber + 1))
          );
          continue;
        }

        if (response.ok) {
          const data = await response.json();

          if (typeof data.note?.updatedAt === "string") {
            latestUpdatedAtRef.current = data.note.updatedAt;
          }

          succeeded = true;
          break;
        }

        if (response.status === 409) {
          conflictDetected = true;
          break;
        }

        if (
          !isRetryableSaveFailure(response.status) ||
          retryNumber === 5
        ) {
          break;
        }

        await new Promise((resolve) =>
          setTimeout(resolve, getSaveRetryDelay(retryNumber + 1))
        );
      }
    } catch {
      // Keep the local draft if response processing or persistence fails.
    } finally {
      saveInFlightRef.current = false;

      if (conflictDetected) {
        saveAgainRef.current = false;
        setSaveState("Conflict â€” draft preserved");
      } else if (saveAgainRef.current) {
        saveAgainRef.current = false;
        setSaveState("Unsaved changes");
      } else if (succeeded) {
        try {
          const storage = window.localStorage;
          removeNoteDraftIfMatches(storage, draftIdentity, snapshot);
        } catch {
          // A stale local draft can be resolved during the next recovery check.
        }

        const contentIsUnchanged =
          latestTitleRef.current === snapshot.title &&
          editor.getText() === snapshot.plainText &&
          JSON.stringify(editor.getJSON()) === JSON.stringify(snapshot.content);

        setSaveState(contentIsUnchanged ? "Saved" : "Unsaved changes");
      } else {
        setSaveState("Save failed");
      }
    }
  }, [editor, projectNotesBase, draftIdentity, recoveryChecked, saveState, canEditContent]);

  // Autosave after typing stops.
  useEffect(() => {
    if (!canEditContent || saveState !== "Unsaved changes") return;

    const timer = setTimeout(() => {
      void save();
    }, 900);

    return () => clearTimeout(timer);
  }, [saveState, save, canEditContent]);

  const loadHistory = useCallback(async () => {
    setHistoryLoading(true);

    try {
      const response = await fetch(
        `${projectNotesBase}/versions`
      );

      if (!response.ok) {
        setActionState("Could not load version history.");
        return;
      }

      const data = await response.json();
      setVersions(data.versions ?? []);
    } catch {
      setActionState("Could not load version history.");
    } finally {
      setHistoryLoading(false);
    }
  }, [projectNotesBase]);

  useEffect(() => {
    if (historyOpen) {
      void loadHistory();
    }
  }, [historyOpen, loadHistory]);

  const restoreVersion = async (version: VersionData) => {
    if (!canEditContent || saveState !== "Saved" || restoringVersion) {
      setActionState("Save your current changes before restoring a version.");
      return;
    }

    const confirmed = window.confirm(
      "Restore this version? Your current note will first be saved in history."
    );

    if (!confirmed) return;

    setRestoringVersion(true);
    setActionState("Restoring version...");

    try {
      const response = await fetch(
        `${projectNotesBase}/versions/${version.id}/restore`,
        { method: "POST" }
      );

      const data = await response.json();

      if (!response.ok) {
        setActionState(data.error ?? "Could not restore this version.");
        return;
      }

      isRestoringRef.current = true;
      latestUpdatedAtRef.current = data.note.updatedAt;
      latestTitleRef.current = data.note.title;
      setTitle(data.note.title);
      editor?.commands.setContent(data.note.content);
      setSaveState("Saved");
      setActionState("Version restored successfully.");

      await loadHistory();
    } catch {
      setActionState("Could not restore this version.");
    } finally {
      isRestoringRef.current = false;
      setRestoringVersion(false);
    }
  };

  // Update note metadata independently of its editor content.
  const updateMetadata = async (changes: MetadataUpdate) => {
    if (isProjectNote || !canEditContent) return false;
    setActionState("Updating...");

    try {
      const response = await fetch(`/api/notes/${initialNote.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(changes),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          typeof data.error === "string"
            ? data.error
            : "Could not update this note."
        );
      }

      if (typeof data.note?.updatedAt === "string") {
        latestUpdatedAtRef.current = data.note.updatedAt;
      }

      if (changes.isFavorite !== undefined) {
        setIsFavorite(changes.isFavorite);
      }

      if (changes.isArchived !== undefined) {
        setIsArchived(changes.isArchived);
      }

      if (changes.folderId !== undefined) {
        setFolderId(changes.folderId ?? "");
      }

      setActionState("Changes saved");
      router.refresh();

      return true;
    } catch (error) {
      setActionState(
        error instanceof Error ? error.message : "Update failed."
      );
      return false;
    }
  };

  const runAI = async (prompt: string, context?: string) => {
    if (!editor) return;

    setBusy(true);
    setAiAnswer("");
    setAiPrompt(prompt);
    setAiOpen(true);

    try {
      const response = await fetch("/api/ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt,
          context: context ?? editor.getText(),
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "AI request failed");
      }

      setAiAnswer(data.answer);
    } catch (error) {
      setAiAnswer(
        error instanceof Error
          ? error.message
          : "Something went wrong."
      );
    } finally {
      setBusy(false);
    }
  };

  const applyAnswer = () => {
    if (!editor || !aiAnswer || !canEditContent) return;

    if (selection) {
      editor.chain().focus().insertContent(aiAnswer).run();
    } else {
      editor
        .chain()
        .focus()
        .insertContentAt(
          editor.state.doc.content.size - 1,
          `\n${aiAnswer}`
        )
        .run();
    }

    setAiAnswer("");
    setAiPrompt("");
    setSaveState("Unsaved changes");
  };

  const searchSelection = () => {
    if (!selection.trim()) return;

    window.open(
      `https://www.google.com/search?q=${encodeURIComponent(selection)}`,
      "_blank",
      "noopener,noreferrer"
    );
  };

  const deleteNote = async () => {
    if (isProjectNote) return;
    if (!window.confirm("Move this note to trash?")) return;

    setActionState("Moving to trash...");

    try {
      const response = await fetch(`/api/notes/${initialNote.id}`, {
        method: "DELETE",
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Could not delete this note.");
      }

      router.push("/workspace/notes");
      router.refresh();
    } catch (error) {
      setActionState(
        error instanceof Error ? error.message : "Delete failed."
      );
    }
  };

  const toolbar = [
    {
      label: "H1",
      icon: <Heading1 size={16} />,
      action: () => editor?.chain().focus().toggleHeading({ level: 1 }).run(),
    },
    {
      label: "H2",
      icon: <Heading2 size={16} />,
      action: () => editor?.chain().focus().toggleHeading({ level: 2 }).run(),
    },
    {
      label: "Bold",
      icon: <Bold size={16} />,
      action: () => editor?.chain().focus().toggleBold().run(),
    },
    {
      label: "Italic",
      icon: <Italic size={16} />,
      action: () => editor?.chain().focus().toggleItalic().run(),
    },
    {
      label: "Underline",
      icon: <UnderlineIcon size={16} />,
      action: () => editor?.chain().focus().toggleUnderline().run(),
    },
    {
      label: "Bullet list",
      icon: <List size={16} />,
      action: () => editor?.chain().focus().toggleBulletList().run(),
    },
    {
      label: "Numbered list",
      icon: <ListOrdered size={16} />,
      action: () => editor?.chain().focus().toggleOrderedList().run(),
    },
    {
      label: "Quote",
      icon: <Quote size={16} />,
      action: () => editor?.chain().focus().toggleBlockquote().run(),
    },
    {
      label: "Code",
      icon: <Code size={16} />,
      action: () => editor?.chain().focus().toggleCodeBlock().run(),
    },
    {
      label: "Undo",
      icon: <Undo size={16} />,
      action: () => editor?.chain().focus().undo().run(),
    },
    {
      label: "Redo",
      icon: <Redo size={16} />,
      action: () => editor?.chain().focus().redo().run(),
    },
  ];

  return (
    <div className="editor-layout">
      <div className="editor-column">
        <div className="editor-topline">
          <span>{isProjectNote ? (projectContext?.projectName ? `${projectContext.projectName} / PROJECT NOTE` : "PROJECT NOTE") : "MY NOTES / DOCUMENT"}</span>
          <div className="save-indicator">
            <Save size={13} />
            {saveState}
          </div>
        </div>

        {recoveryDraft && !isProjectNote && (
          <div
            role="status"
            style={{
              padding: "14px",
              marginBottom: "14px",
              border: "1px solid #D9A441",
              borderRadius: "10px",
              background: "#FFF9E9",
              color: "#18243A",
            }}
          >
            <strong>Unsaved local draft found</strong>
            <p style={{ margin: "6px 0 10px" }}>
              A locally saved draft is available from{" "}
              {new Date(recoveryDraft.savedAt).toLocaleString()}.
              {recoveryDraft.baseUpdatedAt !== initialNote.updatedAt
                ? " The server note has changed since this draft was created. Review it carefully before restoring."
                : " You can restore it or keep the current server version."}
            </p>

            <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
              <button
                type="button"
                className="tool-button"
                onClick={() => {
                  isRestoringRef.current = true;
                  latestTitleRef.current = recoveryDraft.title;
                  setTitle(recoveryDraft.title);
                  editor?.commands.setContent(recoveryDraft.content);
                  setRecoveryDraft(null);
                  setRecoveryChecked(true);
                  setSaveState("Unsaved changes");
                  isRestoringRef.current = false;
                }}
              >
                Restore local draft
              </button>

              <button
                type="button"
                className="tool-button"
                onClick={() => {
                  try {
                    window.localStorage.removeItem(
                      `nwoke:note-draft:${draftIdentity}`
                    );
                  } catch {
                    // Storage may be unavailable; keep the UI responsive.
                  }

                  setRecoveryDraft(null);
                  setRecoveryChecked(true);
                }}
              >
                Keep server version
              </button>
            </div>
          </div>
        )}

        {saveState === "Conflict â€” draft preserved" && (
          <div className="note-history-warning" role="alert">
            <p>
              This note was changed elsewhere after you started editing.
              Your local draft has been preserved and will not overwrite the
              newer server version automatically. Reload the latest version
              to review it, then choose whether to restore your local draft.
            </p>
            <button
              type="button"
              className="tool-button"
              onClick={() => window.location.reload()}
            >
              Reload latest version
            </button>
          </div>
        )}

        <div className="editor-actions">
          <button
            className="tool-button"
            onClick={() => void save()}
            disabled={!canEditContent || saveState === "Saved" || saveState === "Saving..." || saveState === "Conflict â€” draft preserved"}
            title="Save note now"
          >
            <Save size={15} /> Save
          </button>

          <button
            className="tool-button"
            onClick={() => setHistoryOpen(!historyOpen)}
            title="View previous versions"
          >
            <History size={15} /> History
          </button>

          <button
            className="tool-button"
            onClick={() => setAiOpen(!aiOpen)}
          >
            <Sparkles size={15} /> Ask Nwoke AI
          </button>

          {!isProjectNote && (
            <>
              <button className="tool-button" onClick={() => setShareOpen((open) => !open)}>
                <Share2 size={15} /> Share
              </button>

              <button
                className="tool-button"
                onClick={() => void updateMetadata({ isFavorite: !isFavorite })}
                title={isFavorite ? "Remove from favorites" : "Add to favorites"}
              >
                <Star
                  size={15}
                  fill={isFavorite ? "currentColor" : "none"}
                />
                {isFavorite ? "Favorited" : "Favorite"}
              </button>

              <button
                className="tool-button"
                onClick={() =>
                  void updateMetadata({ isArchived: !isArchived })
                }
              >
                <Archive size={15} />
                {isArchived ? "Unarchive" : "Archive"}
              </button>

              <button
                className="tool-button"
                onClick={() => void deleteNote()}
              >
                <Trash2 size={15} /> Trash
              </button>
            </>
          )}
        </div>

        {!isProjectNote && shareOpen && (
          <ShareManager
            noteId={initialNote.id}
            onClose={() => setShareOpen(false)}
          />
        )}

        {!isProjectNote && (
          <div className="note-folder-control">
            <Folder size={16} />
            <label htmlFor="note-folder">Folder:</label>
            <select
              id="note-folder"
              value={folderId}
              onChange={(event) =>
                void updateMetadata({
                  folderId: event.target.value || null,
                })
              }
            >
              <option value="">No folder</option>
              {folders.map((folder) => (
                <option key={folder.id} value={folder.id}>
                  {folder.name}
                </option>
              ))}
            </select>
          </div>
        )}

        {historyOpen && (
          <section className="note-history-panel" aria-label="Note version history">
            <div className="note-history-heading">
              <div>
                <strong>Version history</strong>
                <p>Previous saved versions of this note</p>
              </div>
              <button
                type="button"
                className="tool-button"
                onClick={() => void loadHistory()}
                disabled={historyLoading}
              >
                Refresh
              </button>
            </div>

            {historyLoading ? (
              <p className="note-history-empty">Loading history...</p>
            ) : versions.length === 0 ? (
              <p className="note-history-empty">
                No previous versions yet. Versions are created when you save changes.
              </p>
            ) : (
              <div className="note-history-list">
                {versions.map((version) => (
                  <article className="note-history-item" key={version.id}>
                    <div className="note-history-details">
                      <strong>{version.title || "Untitled note"}</strong>
                      <time dateTime={version.createdAt}>
                        {new Date(version.createdAt).toLocaleString()}
                      </time>
                      <p>{version.plainText.slice(0, 180) || "Empty note"}</p>
                    </div>
                    <button
                      type="button"
                      className="tool-button"
                      onClick={() => void restoreVersion(version)}
                      disabled={!canEditContent || restoringVersion || saveState !== "Saved"}
                    >
                      Restore
                    </button>
                  </article>
                ))}
              </div>
            )}

            {saveState !== "Saved" && (
              <p className="note-history-warning">
                Save your current changes before restoring a previous version.
              </p>
            )}
          </section>
        )}

        {actionState && (
          <p className="note-action-status" role="status">
            {actionState}
          </p>
        )}

        <input
          className="note-title"
          value={title}
          disabled={!canEditContent}
          onChange={(event) => {
            latestTitleRef.current = event.target.value;
            setTitle(event.target.value);
            setSaveState("Unsaved changes");
          }}
          placeholder="Untitled note"
        />

        <div className="format-toolbar">
          {toolbar.map((item) => (
            <button
              key={item.label}
              title={item.label}
              aria-label={item.label}
              onClick={item.action}
              disabled={!canEditContent}
            >
              {item.icon}
            </button>
          ))}

          <span className="toolbar-divider" />

          <button
            title="Highlight"
            aria-label="Highlight"
            onClick={() => editor?.chain().focus().toggleHighlight().run()}
            disabled={!canEditContent}
          >
            <Highlighter size={16} />
          </button>
        </div>

        <EditorContent editor={editor} />

        <div className="editor-footer">
          <span>{editor?.getText().length ?? 0} characters</span>
          <span>
            {editor?.getText().trim()
              ? editor.getText().trim().split(/\s+/).length
              : 0} words
          </span>
          <span>{isProjectNote ? "Project note" : isArchived ? "Archived note" : "Private note"}</span>
        </div>
        <NoteComments noteId={initialNote.id} projectId={projectContext?.projectId} />


        {selection && (
          <div className="selection-tools">
            <span>
              Selected: &quot;{selection.slice(0, 65)}&quot;
            </span>

            <button
              className="tool-button"
              onClick={searchSelection}
            >
              <Search size={14} /> Search web
            </button>

            <button
              className="tool-button"
              onClick={() =>
                void runAI(
                  "Explain the following selected text clearly and accurately.",
                  selection
                )
              }
            >
              <Sparkles size={14} /> Explain
            </button>

            <button
              className="tool-button"
              onClick={() =>
                void runAI(
                  "Improve the writing of the following text while preserving its original meaning.",
                  selection
                )
              }
            >
              <WandSparkles size={14} /> Improve
            </button>
          </div>
        )}
      </div>

      {aiOpen && (
        <aside className="ai-panel">
          <div className="ai-panel-head">
            <div>
              <Sparkles size={17} /> <b>Nwoke AI</b>
            </div>

            <button onClick={() => setAiOpen(false)} aria-label="Close AI panel">
              Ãƒâ€”
            </button>
          </div>

          <p className="muted">
            Your writing assistant, powered by Gemini.
          </p>

          <div className="ai-presets">
            {(
              [
                "Improve writing",
                "Summarize",
                "Explain",
                "Continue writing",
                "Generate ideas",
                "Translate to French",
              ] as Action[]
            ).map((action) => (
              <button
                key={action}
                onClick={() => void runAI(action)}
              >
                {action}
              </button>
            ))}
          </div>

          <textarea
            value={aiPrompt}
            onChange={(event) => setAiPrompt(event.target.value)}
            placeholder="Ask anything about this note..."
          />

          <button
            className="button ai-send"
            disabled={busy || !aiPrompt.trim()}
            onClick={() => void runAI(aiPrompt)}
          >
            {busy ? (
              <LoaderCircle className="spin" size={16} />
            ) : (
              <Sparkles size={16} />
            )}
            Generate
          </button>

          {aiAnswer && (
            <div className="ai-answer">
              <b>AI response</b>
              <p>{aiAnswer}</p>

              <button
                className="button small"
                onClick={applyAnswer}
                disabled={!canEditContent}
              >
                Insert into note
              </button>
            </div>
          )}
        </aside>
      )}
    </div>
  );
}
