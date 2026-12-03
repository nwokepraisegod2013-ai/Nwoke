"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Trash2,
  RotateCcw,
  FileText,
  LoaderCircle,
  AlertTriangle,
} from "lucide-react";

type TrashNote = {
  id: string;
  title: string;
  plainText: string;
  updatedAt: string;
  createdAt: string;
  isFavorite: boolean;
  folder: { name: string } | null;
};

export default function TrashManager() {
  const [notes, setNotes] = useState<TrashNote[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [emptying, setEmptying] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const loadTrash = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const response = await fetch("/api/trash", { cache: "no-store" });
      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Unable to load Trash.");
      }

      setNotes(data.notes ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load Trash.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadTrash();
  }, [loadTrash]);

  async function restoreNote(note: TrashNote) {
    setBusyId(note.id);
    setError("");
    setMessage("");

    try {
      const response = await fetch(`/api/trash/${note.id}`, {
        method: "PATCH",
      });
      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Unable to restore note.");
      }

      setNotes((current) => current.filter((item) => item.id !== note.id));
      setMessage(`"${note.title}" was restored successfully.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to restore note.");
    } finally {
      setBusyId(null);
    }
  }

  async function permanentlyDelete(note: TrashNote) {
    const confirmed = window.confirm(
      `Permanently delete "${note.title}"? This cannot be undone.`
    );

    if (!confirmed) return;

    setBusyId(note.id);
    setError("");
    setMessage("");

    try {
      const response = await fetch(`/api/trash/${note.id}`, {
        method: "DELETE",
      });
      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Unable to permanently delete note.");
      }

      setNotes((current) => current.filter((item) => item.id !== note.id));
      setMessage(`"${note.title}" was permanently deleted.`);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to permanently delete note."
      );
    } finally {
      setBusyId(null);
    }
  }

  async function emptyTrash() {
    if (notes.length === 0) return;

    const confirmed = window.confirm(
      `Permanently delete all ${notes.length} notes in Trash? This cannot be undone.`
    );

    if (!confirmed) return;

    setEmptying(true);
    setError("");
    setMessage("");

    try {
      const response = await fetch("/api/trash", {
        method: "DELETE",
      });
      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Unable to empty Trash.");
      }

      setNotes([]);
      setMessage(`${data.deletedCount} notes permanently deleted.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to empty Trash.");
    } finally {
      setEmptying(false);
    }
  }

  function formatDate(value: string) {
    return new Intl.DateTimeFormat(undefined, {
      dateStyle: "medium",
      timeStyle: "short",
    }).format(new Date(value));
  }

  return (
    <div className="page-wrap">
      <header className="page-header">
        <div>
          <div className="eyebrow">RECENTLY DELETED</div>
          <h1>Trash</h1>
          <p className="muted">
            Restore notes or permanently remove the ones you no longer need.
          </p>
        </div>

        <button
          className="button danger-button"
          type="button"
          onClick={() => void emptyTrash()}
          disabled={notes.length === 0 || emptying || loading}
        >
          {emptying ? (
            <LoaderCircle className="spin" size={16} />
          ) : (
            <Trash2 size={16} />
          )}
          Empty Trash
        </button>
      </header>

      {error && (
        <div className="trash-message trash-error" role="alert">
          <AlertTriangle size={17} />
          {error}
        </div>
      )}

      {message && (
        <p className="trash-message trash-success" role="status">
          {message}
        </p>
      )}

      {loading ? (
        <div className="empty-state">
          <LoaderCircle className="spin" size={25} />
          <p>Loading deleted notes...</p>
        </div>
      ) : notes.length === 0 ? (
        <div className="empty-state">
          <Trash2 size={34} />
          <h2>Your Trash is empty</h2>
          <p>Notes you delete will appear here. You can restore them later.</p>
        </div>
      ) : (
        <div className="trash-list">
          {notes.map((note) => {
            const busy = busyId === note.id || emptying;

            return (
              <article className="trash-item" key={note.id}>
                <div className="trash-item-icon">
                  <FileText size={21} />
                </div>

                <div className="trash-item-content">
                  <h3>{note.title || "Untitled note"}</h3>
                  <p>{note.plainText.slice(0, 180) || "No text preview available."}</p>
                  <div className="trash-item-meta">
                    <span>Deleted: {formatDate(note.updatedAt)}</span>
                    {note.folder && <span>Folder: {note.folder.name}</span>}
                  </div>
                </div>

                <div className="trash-item-actions">
                  <button
                    className="button secondary-button"
                    type="button"
                    onClick={() => void restoreNote(note)}
                    disabled={busy}
                  >
                    {busy ? (
                      <LoaderCircle className="spin" size={15} />
                    ) : (
                      <RotateCcw size={15} />
                    )}
                    Restore
                  </button>

                  <button
                    className="button danger-button"
                    type="button"
                    onClick={() => void permanentlyDelete(note)}
                    disabled={busy}
                  >
                    <Trash2 size={15} />
                    Delete forever
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
