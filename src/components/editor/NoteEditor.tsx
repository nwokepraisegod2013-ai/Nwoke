"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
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
  Star, Archive, Trash2, Folder, ExternalLink
} from "lucide-react";

type NoteData = {
  id: string;
  title: string;
  content: Record<string, unknown>;
  plainText: string;
  isFavorite?: boolean;
  isArchived?: boolean;
  folderId?: string | null;
};

type FolderData = {
  id: string;
  name: string;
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

export default function NoteEditor({ initialNote }: { initialNote: NoteData }) {
  const router = useRouter();

  const [title, setTitle] = useState(initialNote.title);
  const [saveState, setSaveState] = useState("Saved");
  const [actionState, setActionState] = useState("");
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
    onUpdate: () => setSaveState("Unsaved changes"),
  });

  // Load the current user's folders.
  useEffect(() => {
    let active = true;

    async function loadFolders() {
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
  }, []);

  // Save the actual note content.
  const save = useCallback(async () => {
    if (!editor) return;

    setSaveState("Saving...");

    try {
      const response = await fetch(`/api/notes/${initialNote.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          content: editor.getJSON(),
          plainText: editor.getText(),
        }),
      });

      if (!response.ok) {
        setSaveState("Save failed");
        return;
      }

      setSaveState("Saved");
    } catch {
      setSaveState("Save failed");
    }
  }, [editor, initialNote.id, title]);

  // Autosave after typing stops.
  useEffect(() => {
    if (saveState !== "Unsaved changes") return;

    const timer = setTimeout(() => {
      void save();
    }, 900);

    return () => clearTimeout(timer);
  }, [saveState, save]);

  // Update note metadata independently of its editor content.
  const updateMetadata = async (changes: MetadataUpdate) => {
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
    if (!editor || !aiAnswer) return;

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

  const shareNote = async () => {
    setActionState("Creating share link...");

    try {
      const response = await fetch(
        `/api/notes/${initialNote.id}/share`,
        { method: "POST" }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Could not create share link.");
      }

      await navigator.clipboard.writeText(data.url);
      setActionState("Share link copied!");
    } catch (error) {
      setActionState(
        error instanceof Error
          ? error.message
          : "Could not copy the share link."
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
          <span>MY NOTES / DOCUMENT</span>
          <div className="save-indicator">
            <Save size={13} />
            {saveState}
          </div>
        </div>

        <div className="editor-actions">
          <button
            className="tool-button"
            onClick={() => setAiOpen(!aiOpen)}
          >
            <Sparkles size={15} /> Ask Nwoke AI
          </button>

          <button className="tool-button" onClick={shareNote}>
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
        </div>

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

        {actionState && (
          <p className="note-action-status" role="status">
            {actionState}
          </p>
        )}

        <input
          className="note-title"
          value={title}
          onChange={(event) => {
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
            >
              {item.icon}
            </button>
          ))}

          <span className="toolbar-divider" />

          <button
            title="Highlight"
            aria-label="Highlight"
            onClick={() => editor?.chain().focus().toggleHighlight().run()}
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
          <span>{isArchived ? "Archived note" : "Private note"}</span>
        </div>

        {selection && (
          <div className="selection-tools">
            <span>
              Selected: "{selection.slice(0, 65)}"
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
              ×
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
