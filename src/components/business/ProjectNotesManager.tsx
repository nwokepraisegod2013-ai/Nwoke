"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  ArrowLeft, FileText, Plus, Search, Link2, Unlink,
  Loader2, FolderKanban
} from "lucide-react";
import { formatDistanceToNow } from "date-fns";

type ProjectNote = {
  id: string;
  title: string;
  plainText: string;
  updatedAt: string;
  createdAt: string;
  ownerId: string;
};

type ProjectNoteLink = {
  id: string;
  note: ProjectNote;
  createdAt: string;
  addedBy?: {
    id: string;
    name: string | null;
    imageUrl: string | null;
  } | null;
};

type PersonalNote = {
  id: string;
  title: string;
  plainText: string;
  updatedAt: string;
};

type ProjectNotesResponse = {
  project: { id: string; name: string };
  notes: ProjectNoteLink[];
  canManage: boolean;
  role: string;
};

export default function ProjectNotesManager() {
  const params = useParams<{ id: string }>();
  const projectId = params.id;

  const [data, setData] = useState<ProjectNotesResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [creating, setCreating] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [showAttach, setShowAttach] = useState(false);
  const [personalNotes, setPersonalNotes] = useState<PersonalNote[]>([]);
  const [personalQuery, setPersonalQuery] = useState("");
  const [loadingPersonal, setLoadingPersonal] = useState(false);
  const [busyNoteId, setBusyNoteId] = useState("");

  const loadProjectNotes = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const response = await fetch(
        `/api/business/projects/${projectId}/notes`,
        { cache: "no-store" }
      );
      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.error || "Unable to load project notes.");
      }

      setData(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load project notes.");
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    void loadProjectNotes();
  }, [loadProjectNotes]);

  const loadPersonalNotes = useCallback(async (search: string) => {
    setLoadingPersonal(true);

    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set("q", search.trim());

      const response = await fetch(`/api/notes?${params.toString()}`, {
        cache: "no-store",
      });
      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.error || "Unable to load your personal notes.");
      }

      setPersonalNotes(result.notes ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load personal notes.");
    } finally {
      setLoadingPersonal(false);
    }
  }, []);

  useEffect(() => {
    if (showAttach) void loadPersonalNotes(personalQuery);
  }, [showAttach, personalQuery, loadPersonalNotes]);

  const filteredNotes = useMemo(() => {
    const search = query.trim().toLowerCase();
    if (!search) return data?.notes ?? [];

    return (data?.notes ?? []).filter(({ note }) =>
      `${note.title} ${note.plainText}`.toLowerCase().includes(search)
    );
  }, [data, query]);

  async function createNote(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!data?.canManage || creating) return;

    setCreating(true);
    setError("");

    try {
      const response = await fetch(
        `/api/business/projects/${projectId}/notes`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ title: newTitle.trim() || "Untitled note" }),
        }
      );
      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.error || "Unable to create project note.");
      }

      window.location.assign(
        `/workspace/business/projects/${projectId}/notes/${result.link.note.id}`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to create project note.");
      setCreating(false);
    }
  }

  async function attachNote(noteId: string) {
    if (!data?.canManage || busyNoteId) return;

    setBusyNoteId(noteId);
    setError("");

    try {
      const response = await fetch(
        `/api/business/projects/${projectId}/notes`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ noteId }),
        }
      );
      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.error || "Unable to attach this note.");
      }

      setShowAttach(false);
      setPersonalNotes([]);
      await loadProjectNotes();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to attach this note.");
    } finally {
      setBusyNoteId("");
    }
  }

  async function unlinkNote(noteId: string) {
    if (!data?.canManage || busyNoteId) return;

    const confirmed = window.confirm(
      "Unlink this note from the project? The note itself will not be deleted."
    );
    if (!confirmed) return;

    setBusyNoteId(noteId);
    setError("");

    try {
      const response = await fetch(
        `/api/business/projects/${projectId}/notes/${noteId}`,
        { method: "DELETE" }
      );
      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.error || "Unable to unlink this note.");
      }

      await loadProjectNotes();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to unlink this note.");
    } finally {
      setBusyNoteId("");
    }
  }

  return (
    <div className="page-wrap">
      <header className="page-header">
        <div>
          <div className="eyebrow">BUSINESS HUB / PROJECT NOTES</div>
          <h1>{data?.project.name ?? "Project notes"}</h1>
          <p>Shared notes and working documents for this project.</p>
        </div>
        <Link className="button button-secondary" href="/workspace/business">
          <ArrowLeft size={16} /> Business Hub
        </Link>
      </header>

      {error && (
        <div className="form-error" role="alert">
          {error}
        </div>
      )}

      {data?.canManage && (
        <section className="project-notes-actions">
          <form className="project-note-create-form" onSubmit={createNote}>
            <input
              value={newTitle}
              onChange={(event) => setNewTitle(event.target.value)}
              placeholder="New project note title..."
              aria-label="New project note title"
              maxLength={180}
            />
            <button className="button" type="submit" disabled={creating}>
              {creating ? <Loader2 size={16} className="spin" /> : <Plus size={16} />}
              Create note
            </button>
          </form>

          <button
            className="button button-secondary"
            type="button"
            onClick={() => setShowAttach((current) => !current)}
          >
            <Link2 size={16} />
            {showAttach ? "Close personal notes" : "Attach personal note"}
          </button>
        </section>
      )}

      {showAttach && data?.canManage && (
        <section className="project-note-attach-panel">
          <h2>Attach an existing note</h2>
          <p>Only your personal notes that are not already project-linked are available.</p>
          <div className="search-bar">
            <Search size={17} />
            <input
              value={personalQuery}
              onChange={(event) => setPersonalQuery(event.target.value)}
              placeholder="Search your personal notes..."
              aria-label="Search personal notes to attach"
            />
          </div>

          {loadingPersonal ? (
            <p className="project-notes-loading"><Loader2 size={16} className="spin" /> Loading personal notes...</p>
          ) : personalNotes.length ? (
            <div className="project-note-picker-list">
              {personalNotes.map((note) => (
                <div className="project-note-picker-item" key={note.id}>
                  <div>
                    <strong>{note.title}</strong>
                    <p>{note.plainText.slice(0, 100) || "No preview available"}</p>
                  </div>
                  <button
                    className="button button-secondary business-small-button"
                    type="button"
                    disabled={Boolean(busyNoteId)}
                    onClick={() => void attachNote(note.id)}
                  >
                    {busyNoteId === note.id ? <Loader2 size={14} className="spin" /> : <Link2 size={14} />}
                    Attach
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <p className="project-notes-muted">No unlinked personal notes found.</p>
          )}
        </section>
      )}

      <div className="search-bar">
        <Search size={17} />
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search project notes..."
          aria-label="Search project notes"
        />
      </div>

      {loading ? (
        <div className="project-notes-loading">
          <Loader2 size={20} className="spin" /> Loading project notes...
        </div>
      ) : filteredNotes.length ? (
        <div className="note-grid">
          {filteredNotes.map(({ note, addedBy }) => (
            <article className="note-card project-note-card" key={note.id}>
              <Link
                href={`/workspace/business/projects/${projectId}/notes/${note.id}`}
                className="project-note-card-link"
              >
                <div className="note-card-top">
                  <FileText size={17} />
                  <FolderKanban size={15} />
                </div>
                <h3>{note.title}</h3>
                <p>{note.plainText.slice(0, 135) || "Open this project note to start working..."}</p>
                <small>
                  Edited {formatDistanceToNow(new Date(note.updatedAt), { addSuffix: true })}
                </small>
                {addedBy?.name && <small>Added by {addedBy.name}</small>}
              </Link>
              {data?.canManage && (
                <button
                  className="project-note-unlink"
                  type="button"
                  disabled={Boolean(busyNoteId)}
                  onClick={() => void unlinkNote(note.id)}
                  aria-label={`Unlink ${note.title}`}
                  title="Unlink note from project"
                >
                  {busyNoteId === note.id ? <Loader2 size={15} className="spin" /> : <Unlink size={15} />}
                  Unlink
                </button>
              )}
            </article>
          ))}
        </div>
      ) : (
        <div className="empty-state">
          <FileText size={32} />
          <h2>{query ? "No matching project notes" : "No project notes yet"}</h2>
          <p>
            {query
              ? "Try another search term."
              : data?.canManage
                ? "Create a project note or attach one of your existing personal notes."
                : "Project notes added by your workspace managers will appear here."}
          </p>
        </div>
      )}

      {data && (
        <p className="project-notes-role">
          Workspace access: {data.role.toLowerCase().replaceAll("_", " ")}
        </p>
      )}
    </div>
  );
}
