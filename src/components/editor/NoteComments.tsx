"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { SignInButton, useUser } from "@clerk/nextjs";

type CommentAuthor = {
  id: string;
  name: string | null;
  imageUrl: string | null;
};

type NoteComment = {
  id: string;
  content: string;
  editedAt: string | null;
  createdAt: string;
  parentId: string | null;
  author: CommentAuthor;
};

type CommentResponse = {
  comments?: NoteComment[];
  currentUserId?: string;
  ownerId?: string;
  canManage?: boolean;
  error?: string;
};

type Props = {
  noteId?: string;
  token?: string;
  projectId?: string;
};

export default function NoteComments({
  noteId,
  token,
  projectId,
}: Props) {
  const { isLoaded, isSignedIn } = useUser();

  const [comments, setComments] = useState<NoteComment[]>([]);
  const [currentUserId, setCurrentUserId] = useState("");
  const [ownerId, setOwnerId] = useState("");
  const [canManageProject, setCanManageProject] = useState(false);
  const [draft, setDraft] = useState("");
  const [replyDraft, setReplyDraft] = useState("");
  const [replyTo, setReplyTo] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState("");
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const endpoint = useMemo(() => {
    if (token) return `/api/share/${encodeURIComponent(token)}/comments`;

    if (projectId && noteId) {
      return `/api/business/projects/${encodeURIComponent(projectId)}/notes/${encodeURIComponent(noteId)}/comments`;
    }

    if (noteId) return `/api/notes/${encodeURIComponent(noteId)}/comments`;
    return "";
  }, [noteId, projectId, token]);

  const isShared = Boolean(token);
  const isProjectNote = Boolean(projectId);

  const loadComments = useCallback(async () => {
    if (!endpoint || !isSignedIn) {
      setLoading(false);
      return;
    }

    setLoading(true);
    setError("");

    try {
      const response = await fetch(endpoint, {
        method: "GET",
        cache: "no-store",
      });

      const data = (await response.json()) as CommentResponse;

      if (!response.ok) {
        throw new Error(data.error || "Could not load comments.");
      }

      setComments(data.comments ?? []);
      setCurrentUserId(data.currentUserId ?? "");
      setOwnerId(data.ownerId ?? "");
      setCanManageProject(data.canManage ?? false);
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Could not load comments."
      );
    } finally {
      setLoading(false);
    }
  }, [endpoint, isSignedIn]);

  useEffect(() => {
    if (isLoaded) void loadComments();
  }, [isLoaded, loadComments]);

  const isOwner = isShared
    ? Boolean(ownerId) && ownerId === currentUserId
    : !isProjectNote;

  async function submitComment(parentId?: string) {
    const content = (parentId ? replyDraft : draft).trim();

    if (!content || submitting) return;

    setSubmitting(true);
    setError("");
    setNotice("");

    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          content,
          ...(parentId ? { parentId } : {}),
        }),
      });

      const data = (await response.json()) as {
        comment?: NoteComment;
        error?: string;
      };

      if (!response.ok || !data.comment) {
        throw new Error(data.error || "Could not post this comment.");
      }

      if (parentId) {
        setReplyDraft("");
        setReplyTo(null);
      } else {
        setDraft("");
      }

      await loadComments();
      setNotice("Comment posted.");
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Could not post this comment."
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function saveEdit(commentId: string) {
    const content = editDraft.trim();

    if (!content || submitting) return;

    setSubmitting(true);
    setError("");
    setNotice("");

    try {
      const response = await fetch(
        `${endpoint}/${encodeURIComponent(commentId)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ content }),
        }
      );

      const data = (await response.json()) as {
        comment?: NoteComment;
        error?: string;
      };

      if (!response.ok || !data.comment) {
        throw new Error(data.error || "Could not update this comment.");
      }

      setEditingId(null);
      setEditDraft("");
      await loadComments();
      setNotice("Comment updated.");
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Could not update this comment."
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function deleteComment(commentId: string) {
    if (submitting) return;
    if (!window.confirm("Delete this comment?")) return;

    setSubmitting(true);
    setError("");
    setNotice("");

    try {
      const response = await fetch(
        `${endpoint}/${encodeURIComponent(commentId)}`,
        { method: "DELETE" }
      );

      const data = (await response.json()) as { error?: string };

      if (!response.ok) {
        throw new Error(data.error || "Could not delete this comment.");
      }

      await loadComments();
      setNotice("Comment deleted.");
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Could not delete this comment."
      );
    } finally {
      setSubmitting(false);
    }
  }

  function renderComment(comment: NoteComment, isReply = false) {
    const canManage =
      comment.author.id === currentUserId ||
      (isProjectNote ? canManageProject : isOwner);

    const replies = isReply
      ? []
      : comments.filter((item) => item.parentId === comment.id);

    const displayName = comment.author.name?.trim() || "Nwoke member";

    return (
      <article
        className={`note-comment${isReply ? " note-comment-reply" : ""}`}
        key={comment.id}
      >
        <div className="note-comment-avatar">
          {comment.author.imageUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={comment.author.imageUrl} alt="" />
          ) : (
            displayName.slice(0, 1).toUpperCase()
          )}
        </div>

        <div className="note-comment-main">
          <div className="note-comment-heading">
            <strong>{displayName}</strong>
            <time dateTime={comment.createdAt}>
              {new Date(comment.createdAt).toLocaleString()}
            </time>
            {comment.editedAt && (
              <span className="note-comment-edited">Edited</span>
            )}
          </div>

          {editingId === comment.id ? (
            <div className="note-comment-edit">
              <textarea
                value={editDraft}
                maxLength={5000}
                onChange={(event) => setEditDraft(event.target.value)}
                aria-label="Edit comment"
              />
              <div className="note-comment-actions">
                <button
                  type="button"
                  onClick={() => void saveEdit(comment.id)}
                  disabled={submitting || !editDraft.trim()}
                >
                  Save
                </button>
                <button
                  type="button"
                  className="note-comment-muted-button"
                  onClick={() => {
                    setEditingId(null);
                    setEditDraft("");
                  }}
                >
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <p className="note-comment-content">{comment.content}</p>
          )}

          {editingId !== comment.id && (
            <div className="note-comment-actions">
              {!isReply && (
                <button
                  type="button"
                  className="note-comment-muted-button"
                  onClick={() => {
                    setReplyTo(replyTo === comment.id ? null : comment.id);
                    setReplyDraft("");
                  }}
                >
                  Reply
                </button>
              )}

              {canManage && (
                <>
                  <button
                    type="button"
                    className="note-comment-muted-button"
                    onClick={() => {
                      setEditingId(comment.id);
                      setEditDraft(comment.content);
                    }}
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    className="note-comment-danger-button"
                    onClick={() => void deleteComment(comment.id)}
                    disabled={submitting}
                  >
                    Delete
                  </button>
                </>
              )}
            </div>
          )}

          {replyTo === comment.id && !isReply && (
            <div className="note-comment-reply-form">
              <textarea
                value={replyDraft}
                maxLength={5000}
                onChange={(event) => setReplyDraft(event.target.value)}
                placeholder="Write a reply..."
                aria-label="Write a reply"
              />
              <button
                type="button"
                onClick={() => void submitComment(comment.id)}
                disabled={submitting || !replyDraft.trim()}
              >
                {submitting ? "Posting..." : "Post reply"}
              </button>
            </div>
          )}

          {replies.length > 0 && (
            <div className="note-comment-replies">
              {replies.map((reply) => renderComment(reply, true))}
            </div>
          )}
        </div>
      </article>
    );
  }

  if (!isLoaded) {
    return (
      <section className="note-comments">
        <p className="note-comments-loading">Loading discussion...</p>
      </section>
    );
  }

  return (
    <section className="note-comments" aria-labelledby="note-comments-title">
      <div className="note-comments-header">
        <div>
          <h2 id="note-comments-title">Discussion</h2>
          <p>
            {comments.length} {comments.length === 1 ? "comment" : "comments"}
          </p>
        </div>
      </div>

      {!isSignedIn ? (
        <div className="note-comments-signin">
          <p>Sign in to read and participate in this discussion.</p>
          <SignInButton mode="modal">
            <button type="button" className="note-comments-primary">
              Sign in to continue
            </button>
          </SignInButton>
        </div>
      ) : (
        <>
          {error && (
            <p className="note-comments-error" role="alert">
              {error}
            </p>
          )}
          {notice && (
            <p className="note-comments-notice" role="status">
              {notice}
            </p>
          )}

          <div className="note-comment-compose">
            <textarea
              value={draft}
              maxLength={5000}
              onChange={(event) => setDraft(event.target.value)}
              placeholder="Share a thought or leave a comment..."
              aria-label="Write a comment"
            />
            <div className="note-comment-compose-footer">
              <span>{draft.length}/5000</span>
              <button
                type="button"
                className="note-comments-primary"
                onClick={() => void submitComment()}
                disabled={submitting || !draft.trim()}
              >
                {submitting ? "Posting..." : "Post comment"}
              </button>
            </div>
          </div>

          {loading ? (
            <p className="note-comments-loading">Loading comments...</p>
          ) : comments.filter((comment) => comment.parentId === null).length ===
            0 ? (
            <p className="note-comments-empty">
              No comments yet. Start the discussion.
            </p>
          ) : (
            <div className="note-comments-list">
              {comments
                .filter((comment) => comment.parentId === null)
                .map((comment) => renderComment(comment))}
            </div>
          )}
        </>
      )}
    </section>
  );
}
