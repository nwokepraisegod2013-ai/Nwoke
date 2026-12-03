"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Folder, FolderOpen, Plus, Pencil, Trash2, FileText,
  LoaderCircle, X, Check, MoreHorizontal, Search,
  ChevronDown, ArrowUpRight
} from "lucide-react";

type FolderNote = {
  id: string;
  title: string;
  plainText: string;
  updatedAt: string;
};

type FolderData = {
  id: string;
  name: string;
  notes: FolderNote[];
};

export default function FolderManager() {
  const [folders, setFolders] = useState<FolderData[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [expanded, setExpanded] = useState<string | null>(null);
  const [dialog, setDialog] = useState<"create" | "rename" | null>(null);
  const [activeFolder, setActiveFolder] = useState<FolderData | null>(null);
  const [folderName, setFolderName] = useState("");

  const loadFolders = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const response = await fetch("/api/folders");
      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Unable to load folders.");
      }

      setFolders(data.folders ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load folders.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadFolders();
  }, [loadFolders]);

  function openCreateDialog() {
    setFolderName("");
    setActiveFolder(null);
    setDialog("create");
    setError("");
  }

  function openRenameDialog(folder: FolderData) {
    setFolderName(folder.name);
    setActiveFolder(folder);
    setDialog("rename");
    setError("");
  }

  async function submitFolder(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const cleanName = folderName.trim();

    if (!cleanName) return;

    setSaving(true);
    setError("");

    try {
      const isRename = dialog === "rename" && activeFolder;
      const response = await fetch(
        isRename ? `/api/folders/${activeFolder.id}` : "/api/folders",
        {
          method: isRename ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name: cleanName }),
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          typeof data.error === "string"
            ? data.error
            : `Unable to ${isRename ? "rename" : "create"} folder.`
        );
      }

      setDialog(null);
      setFolderName("");
      setActiveFolder(null);
      await loadFolders();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to save folder.");
    } finally {
      setSaving(false);
    }
  }

  async function deleteFolder(folder: FolderData) {
    const confirmed = window.confirm(
      `Delete "${folder.name}"? Its notes will remain in All notes but will no longer belong to this folder.`
    );

    if (!confirmed) return;

    setError("");

    try {
      const response = await fetch(`/api/folders/${folder.id}`, {
        method: "DELETE",
      });
      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Unable to delete folder.");
      }

      if (expanded === folder.id) setExpanded(null);
      await loadFolders();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to delete folder.");
    }
  }

  const visibleFolders = folders.filter((folder) =>
    folder.name.toLowerCase().includes(search.toLowerCase())
  );

  const totalNotes = folders.reduce(
    (total, folder) => total + folder.notes.length,
    0
  );

  function formatDate(value: string) {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "Recently updated";

    return new Intl.DateTimeFormat(undefined, {
      month: "short",
      day: "numeric",
      year: "numeric",
    }).format(date);
  }

  return (
    <main className="page-wrap folders-page">
      <header className="folders-page-header">
        <div className="folders-heading-copy">
          <div className="eyebrow">YOUR PERSONAL LIBRARY</div>
          <h1>Folders</h1>
          <p className="muted">
            Keep your notes organised in collections that work for you.
          </p>
        </div>

        <button className="button folders-create-button" onClick={openCreateDialog}>
          <Plus size={17} />
          New folder
        </button>
      </header>

      <section className="folders-overview" aria-label="Folder overview">
        <div className="folders-overview-item">
          <span className="folders-overview-icon">
            <Folder size={18} />
          </span>
          <div>
            <strong>{folders.length}</strong>
            <span>Total folders</span>
          </div>
        </div>
        <div className="folders-overview-divider" />
        <div className="folders-overview-item">
          <span className="folders-overview-icon folders-overview-icon-blue">
            <FileText size={18} />
          </span>
          <div>
            <strong>{totalNotes}</strong>
            <span>Notes organised</span>
          </div>
        </div>
      </section>

      <div className="folders-toolbar">
        <div>
          <h2>Your collections</h2>
          <p>Browse and manage your folders.</p>
        </div>

        <label className="folders-search">
          <Search size={16} />
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search folders"
            aria-label="Search folders"
          />
        </label>
      </div>

      {error && (
        <div className="folders-error" role="alert">
          {error}
        </div>
      )}

      {loading ? (
        <div className="folders-loading">
          <LoaderCircle className="spin" size={24} />
          <span>Loading your collections...</span>
        </div>
      ) : visibleFolders.length === 0 ? (
        <div className="folders-empty">
          <div className="folders-empty-icon">
            {search ? <Search size={25} /> : <FolderOpen size={27} />}
          </div>
          <h3>{search ? "No matching folders" : "Your library starts here"}</h3>
          <p>
            {search
              ? "Try another search term."
              : "Create your first folder to bring related notes together."}
          </p>
          {!search && (
            <button className="button" onClick={openCreateDialog}>
              <Plus size={16} /> Create your first folder
            </button>
          )}
        </div>
      ) : (
        <div className="folders-grid">
          {visibleFolders.map((folder, index) => {
            const isExpanded = expanded === folder.id;
            const latestNote = folder.notes
              .slice()
              .sort(
                (a, b) =>
                  new Date(b.updatedAt).getTime() -
                  new Date(a.updatedAt).getTime()
              )[0];

            return (
              <article
                className={`folder-card ${isExpanded ? "folder-card-expanded" : ""}`}
                key={folder.id}
              >
                <div className="folder-card-top">
                  <div className={`folder-card-icon folder-tone-${index % 5}`}>
                    <Folder size={25} strokeWidth={1.8} />
                  </div>

                  <div className="folder-card-actions">
                    <button
                      className="folder-icon-action"
                      onClick={() => openRenameDialog(folder)}
                      title="Rename folder"
                      aria-label={`Rename ${folder.name}`}
                    >
                      <Pencil size={15} />
                    </button>
                    <button
                      className="folder-icon-action folder-delete-action"
                      onClick={() => void deleteFolder(folder)}
                      title="Delete folder"
                      aria-label={`Delete ${folder.name}`}
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>

                <button
                  className="folder-card-main"
                  onClick={() =>
                    setExpanded(isExpanded ? null : folder.id)
                  }
                  aria-expanded={isExpanded}
                >
                  <span className="folder-card-name">{folder.name}</span>
                  <span className="folder-card-description">
                    {folder.notes.length === 1
                      ? "1 note"
                      : `${folder.notes.length} notes`}
                  </span>
                </button>

                <div className="folder-card-bottom">
                  <span>
                    {latestNote
                      ? `Updated ${formatDate(latestNote.updatedAt)}`
                      : "No notes yet"}
                  </span>
                  <button
                    className="folder-open-link"
                    onClick={() =>
                      setExpanded(isExpanded ? null : folder.id)
                    }
                    aria-label={`${isExpanded ? "Hide" : "View"} notes in ${folder.name}`}
                  >
                    {isExpanded ? <ChevronDown size={17} /> : <ArrowUpRight size={17} />}
                  </button>
                </div>

                {isExpanded && (
                  <div className="folder-card-notes">
                    <div className="folder-card-notes-heading">
                      <span>Notes in this folder</span>
                      <span>{folder.notes.length}</span>
                    </div>

                    {folder.notes.length === 0 ? (
                      <p className="folder-card-no-notes">
                        No notes in this folder yet. Assign notes from the editor.
                      </p>
                    ) : (
                      folder.notes.map((note) => (
                        <Link
                          href={`/workspace/notes/${note.id}`}
                          className="folder-note-link"
                          key={note.id}
                        >
                          <FileText size={16} />
                          <span>
                            <strong>{note.title || "Untitled note"}</strong>
                            <small>
                              {note.plainText.slice(0, 72) || "No preview available"}
                            </small>
                          </span>
                          <ArrowUpRight size={14} />
                        </Link>
                      ))
                    )}
                  </div>
                )}
              </article>
            );
          })}

          <button className="folder-add-card" onClick={openCreateDialog}>
            <span className="folder-add-card-icon"><Plus size={22} /></span>
            <strong>Create a folder</strong>
            <span>Start a new collection</span>
          </button>
        </div>
      )}

      {dialog && (
        <div
          className="folder-dialog-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !saving) {
              setDialog(null);
            }
          }}
        >
          <section
            className="folder-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="folder-dialog-title"
          >
            <div className="folder-dialog-header">
              <div className="folder-dialog-icon">
                {dialog === "create" ? <Folder size={21} /> : <Pencil size={20} />}
              </div>
              <button
                className="folder-dialog-close"
                onClick={() => setDialog(null)}
                disabled={saving}
                aria-label="Close dialog"
              >
                <X size={19} />
              </button>
            </div>

            <h2 id="folder-dialog-title">
              {dialog === "create" ? "Create a new folder" : "Rename folder"}
            </h2>
            <p>
              {dialog === "create"
                ? "Give this collection a name so your notes stay organised."
                : "Choose a new name for this collection."}
            </p>

            <form onSubmit={submitFolder}>
              <label htmlFor="folder-name-input">Folder name</label>
              <input
                id="folder-name-input"
                autoFocus
                value={folderName}
                onChange={(event) => setFolderName(event.target.value)}
                placeholder="e.g. Project ideas"
                maxLength={80}
                required
              />

              {error && <span className="folder-dialog-error">{error}</span>}

              <div className="folder-dialog-actions">
                <button
                  type="button"
                  className="folder-dialog-cancel"
                  onClick={() => setDialog(null)}
                  disabled={saving}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="button"
                  disabled={saving || !folderName.trim()}
                >
                  {saving ? (
                    <LoaderCircle className="spin" size={16} />
                  ) : (
                    <Check size={16} />
                  )}
                  {dialog === "create" ? "Create folder" : "Save changes"}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </main>
  );
}
