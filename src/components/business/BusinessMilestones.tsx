"use client";

import { useCallback, useEffect, useState } from "react";
import {
  CalendarDays, CheckCircle2, Flag, Loader2, Plus, Trash2
} from "lucide-react";

type Milestone = {
  id: string;
  title: string;
  description: string | null;
  status: "PLANNED" | "IN_PROGRESS" | "COMPLETED" | "BLOCKED";
  dueDate: string | null;
  completedAt: string | null;
  createdAt: string;
};

type Props = {
  projectId: string;
  canManage: boolean;
};

const statuses = ["PLANNED", "IN_PROGRESS", "COMPLETED", "BLOCKED"] as const;

function statusLabel(value: string) {
  return value.replaceAll("_", " ").toLowerCase()
    .replace(/\b\w/g, character => character.toUpperCase());
}

function dateValue(value: string | null) {
  return value ? value.slice(0, 10) : "";
}

function isOverdue(milestone: Milestone) {
  if (!milestone.dueDate || milestone.status === "COMPLETED") return false;

  const due = new Date(milestone.dueDate);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  due.setHours(0, 0, 0, 0);

  return due.getTime() < today.getTime();
}

export default function BusinessMilestones({ projectId, canManage }: Props) {
  const [milestones, setMilestones] = useState<Milestone[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const response = await fetch(
        `/api/business/milestones?projectId=${encodeURIComponent(projectId)}`
      );
      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(data.error || "Unable to load milestones.");
      }

      setMilestones(data.milestones || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load milestones.");
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    void load();
  }, [load]);

  function resetForm() {
    setTitle("");
    setDescription("");
    setDueDate("");
    setEditingId(null);
    setShowForm(false);
  }

  function beginEdit(milestone: Milestone) {
    setEditingId(milestone.id);
    setTitle(milestone.title);
    setDescription(milestone.description || "");
    setDueDate(dateValue(milestone.dueDate));
    setShowForm(true);
    setError("");
  }

  async function saveMilestone(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!title.trim()) return;

    setSaving(true);
    setError("");

    try {
      const payload = {
        title: title.trim(),
        description: description.trim() || null,
        dueDate: dueDate
          ? new Date(`${dueDate}T12:00:00`).toISOString()
          : null,
        ...(!editingId ? { projectId } : {}),
      };

      const response = await fetch(
        editingId
          ? `/api/business/milestones/${editingId}`
          : "/api/business/milestones",
        {
          method: editingId ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        }
      );

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(data.error || "Unable to save milestone.");
      }

      resetForm();
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to save milestone.");
    } finally {
      setSaving(false);
    }
  }

  async function updateStatus(id: string, status: string) {
    setError("");

    try {
      const response = await fetch(`/api/business/milestones/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(data.error || "Unable to update milestone.");
      }

      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to update milestone.");
    }
  }

  async function deleteMilestone(milestone: Milestone) {
    if (!window.confirm(`Delete milestone "${milestone.title}"?`)) return;

    setError("");

    try {
      const response = await fetch(`/api/business/milestones/${milestone.id}`, {
        method: "DELETE",
      });

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(data.error || "Unable to delete milestone.");
      }

      if (editingId === milestone.id) resetForm();
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to delete milestone.");
    }
  }

  const completed = milestones.filter(item => item.status === "COMPLETED").length;
  const overdue = milestones.filter(isOverdue).length;
  const progress = milestones.length
    ? Math.round((completed / milestones.length) * 100)
    : 0;

  return (
    <section className="business-milestones">
      <div className="business-milestone-heading">
        <div className="business-milestone-title">
          <Flag size={16} />
          <strong>Milestones</strong>
          <span>{completed}/{milestones.length} completed</span>
        </div>

        {canManage && (<button
          className="button button-secondary business-small-button"
          type="button"
          onClick={() => {
            if (showForm && !editingId) {
              resetForm();
            } else {
              setEditingId(null);
              setTitle("");
              setDescription("");
              setDueDate("");
              setShowForm(true);
            }
          }}
        >
          <Plus size={14} /> Add milestone
        </button>)}
      </div>

      {milestones.length > 0 && (
        <div className="business-milestone-progress">
          <div className="business-milestone-progress-track">
            <span style={{ width: `${progress}%` }} />
          </div>
          <span>{progress}%</span>
        </div>
      )}

      {overdue > 0 && (
        <p className="business-milestone-overdue">
          {overdue} overdue {overdue === 1 ? "milestone" : "milestones"}
        </p>
      )}

      {error && (
        <div className="business-milestone-error" role="alert">{error}</div>
      )}

      {showForm && canManage && (
        <form className="business-milestone-form" onSubmit={saveMilestone}>
          <label>
            Milestone title
            <input
              autoFocus
              value={title}
              onChange={event => setTitle(event.target.value)}
              placeholder="e.g. Complete product design"
              maxLength={160}
              required
            />
          </label>

          <label>
            Description
            <textarea
              value={description}
              onChange={event => setDescription(event.target.value)}
              placeholder="Describe the expected outcome..."
              maxLength={2000}
              rows={2}
            />
          </label>

          <label>
            Due date
            <input
              type="date"
              value={dueDate}
              onChange={event => setDueDate(event.target.value)}
            />
          </label>

          <div className="business-milestone-form-actions">
            <button className="button" type="submit" disabled={saving}>
              {saving ? "Saving..." : editingId ? "Save changes" : "Create milestone"}
            </button>
            <button
              className="button button-secondary"
              type="button"
              onClick={resetForm}
              disabled={saving}
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {loading ? (
        <div className="business-milestone-loading">
          <Loader2 size={16} className="business-spinner" /> Loading milestones...
        </div>
      ) : milestones.length === 0 ? (
        <p className="business-milestone-empty">
          No milestones yet. Add milestones to track important project outcomes.
        </p>
      ) : (
        <div className="business-milestone-list">
          {milestones.map(milestone => (
            <article className="business-milestone-row" key={milestone.id}>
              <span className={`business-milestone-check ${milestone.status === "COMPLETED" ? "is-complete" : ""}`}>
                {milestone.status === "COMPLETED"
                  ? <CheckCircle2 size={17} />
                  : <Flag size={16} />}
              </span>

              <div className="business-milestone-details">
                <strong>{milestone.title}</strong>
                {milestone.description && <p>{milestone.description}</p>}
                <span className={isOverdue(milestone) ? "is-overdue" : ""}>
                  <CalendarDays size={13} />
                  {milestone.dueDate
                    ? new Intl.DateTimeFormat("en", {
                        day: "numeric",
                        month: "short",
                        year: "numeric",
                      }).format(new Date(milestone.dueDate))
                    : "No due date"}
                  {isOverdue(milestone) ? " · Overdue" : ""}
                </span>
              </div>

              {canManage ? (
  <>
    <select
      aria-label={`Status for ${milestone.title}`}
      value={milestone.status}
      onChange={event => void updateStatus(milestone.id, event.target.value)}
    >
      {statuses.map(status => (
        <option key={status} value={status}>{statusLabel(status)}</option>
      ))}
    </select>

    <button
      className="button button-secondary business-small-button"
      type="button"
      onClick={() => beginEdit(milestone)}
    >
      Edit
    </button>

    <button
      className="business-icon-button business-delete-button"
      type="button"
      onClick={() => void deleteMilestone(milestone)}
      aria-label={`Delete ${milestone.title}`}
    >
      <Trash2 size={15} />
    </button>
  </>
) : (
  <span className="business-readonly-status">{statusLabel(milestone.status)}</span>
)}
            </article>
          ))}
        </div>
      )}
    </section>
  );
}