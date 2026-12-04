"use client";

import { useEffect, useState } from "react";
import {
  Copy,
  Link2,
  LoaderCircle,
  Plus,
  ShieldCheck,
  Trash2,
  X,
} from "lucide-react";

type ShareItem = {
  id: string;
  url: string;
  permission: "VIEW" | "EDIT";
  expiresAt: string | null;
  revokedAt: string | null;
  createdAt: string;
};

export default function ShareManager({
  noteId,
  onClose,
}: {
  noteId: string;
  onClose: () => void;
}) {
  const [shares, setShares] = useState<ShareItem[]>([]);
  const [permission, setPermission] = useState<"VIEW" | "EDIT">("VIEW");
  const [expiryDays, setExpiryDays] = useState("7");
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [revokingId, setRevokingId] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    let active = true;

    async function loadShares() {
      setLoading(true);
      setError("");

      try {
        const response = await fetch(`/api/notes/${noteId}/share`);
        const data = await response.json();

        if (!response.ok) {
          throw new Error(data.error || "Could not load share links.");
        }

        if (active) {
          setShares(Array.isArray(data.shares) ? data.shares : []);
        }
      } catch (loadError) {
        if (active) {
          setError(
            loadError instanceof Error
              ? loadError.message
              : "Could not load share links."
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    void loadShares();

    return () => {
      active = false;
    };
  }, [noteId, refreshKey]);

  const createShare = async () => {
    setCreating(true);
    setError("");
    setNotice("");

    try {
      const response = await fetch(`/api/notes/${noteId}/share`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          permission,
          expiryDays: expiryDays === "never" ? null : Number(expiryDays),
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Could not create share link.");
      }

      const url = data.share?.url;

      if (!url) {
        throw new Error("The server did not return a share link.");
      }

      setRefreshKey((value) => value + 1);

      try {
        await navigator.clipboard.writeText(url);
        setNotice("Share link created and copied.");
      } catch {
        setNotice("Share link created. Copy it from the list below.");
      }
    } catch (createError) {
      setError(
        createError instanceof Error
          ? createError.message
          : "Could not create share link."
      );
    } finally {
      setCreating(false);
    }
  };

  const copyShare = async (url: string) => {
    setError("");
    setNotice("");

    try {
      await navigator.clipboard.writeText(url);
      setNotice("Link copied to clipboard.");
    } catch {
      setError("Clipboard access failed. Select and copy the link manually.");
    }
  };

  const revokeShare = async (shareId: string) => {
    setRevokingId(shareId);
    setError("");
    setNotice("");

    try {
      const response = await fetch(
        `/api/notes/${noteId}/share/${shareId}`,
        { method: "DELETE" }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Could not revoke this link.");
      }

      setNotice("Share link revoked.");
      setRefreshKey((value) => value + 1);
    } catch (revokeError) {
      setError(
        revokeError instanceof Error
          ? revokeError.message
          : "Could not revoke this link."
      );
    } finally {
      setRevokingId("");
    }
  };

  return (
    <section className="share-manager" aria-label="Manage note sharing">
      <div className="share-manager-heading">
        <div>
          <div className="share-manager-title">
            <Link2 size={17} />
            <strong>Share this note</strong>
          </div>
          <p>Control who can view or edit this document.</p>
        </div>

        <button
          type="button"
          className="share-close-button"
          onClick={onClose}
          aria-label="Close share manager"
        >
          <X size={18} />
        </button>
      </div>

      <div className="share-create-form">
        <label>
          Permission
          <select
            value={permission}
            onChange={(event) =>
              setPermission(event.target.value as "VIEW" | "EDIT")
            }
          >
            <option value="VIEW">Can view</option>
            <option value="EDIT">Can edit</option>
          </select>
        </label>

        <label>
          Link expiry
          <select
            value={expiryDays}
            onChange={(event) => setExpiryDays(event.target.value)}
          >
            <option value="1">1 day</option>
            <option value="7">7 days</option>
            <option value="30">30 days</option>
            <option value="never">Never expires</option>
          </select>
        </label>

        <button
          type="button"
          className="button share-create-button"
          onClick={() => void createShare()}
          disabled={creating}
        >
          {creating ? (
            <LoaderCircle className="spin" size={15} />
          ) : (
            <Plus size={15} />
          )}
          Create link
        </button>
      </div>

      {error && (
        <p className="share-feedback share-error" role="alert">
          {error}
        </p>
      )}

      {notice && (
        <p className="share-feedback share-success" role="status">
          {notice}
        </p>
      )}

      <div className="share-list-heading">
        <strong>Existing links</strong>
        <span>{shares.length} total</span>
      </div>

      {loading ? (
        <p className="share-empty">
          <LoaderCircle className="spin" size={16} /> Loading links...
        </p>
      ) : shares.length === 0 ? (
        <p className="share-empty">
          No share links yet. Create one to collaborate on this note.
        </p>
      ) : (
        <div className="share-list">
          {shares.map((share) => {
            const expired =
              share.expiresAt !== null &&
              new Date(share.expiresAt).getTime() <= Date.now();

            const inactive = Boolean(share.revokedAt) || expired;

            return (
              <article className="share-item" key={share.id}>
                <div className="share-item-main">
                  <div className="share-item-label">
                    <ShieldCheck size={15} />
                    <strong>
                      {share.permission === "EDIT" ? "Can edit" : "Can view"}
                    </strong>
                    <span className={inactive ? "share-status inactive" : "share-status"}>
                      {share.revokedAt
                        ? "Revoked"
                        : expired
                          ? "Expired"
                          : "Active"}
                    </span>
                  </div>

                  <input
                    aria-label="Share link"
                    readOnly
                    value={share.url}
                    onFocus={(event) => event.currentTarget.select()}
                  />

                  <small>
                    {share.expiresAt
                      ? `Expires ${new Date(share.expiresAt).toLocaleString()}`
                      : "No expiry"}
                  </small>
                </div>

                <div className="share-item-actions">
                  {!inactive && (
                    <>
                      <button
                        type="button"
                        className="share-icon-button"
                        onClick={() => void copyShare(share.url)}
                        title="Copy link"
                        aria-label="Copy share link"
                      >
                        <Copy size={15} />
                      </button>

                      <button
                        type="button"
                        className="share-icon-button share-revoke-button"
                        onClick={() => void revokeShare(share.id)}
                        disabled={revokingId === share.id}
                        title="Revoke link"
                        aria-label="Revoke share link"
                      >
                        {revokingId === share.id ? (
                          <LoaderCircle className="spin" size={15} />
                        ) : (
                          <Trash2 size={15} />
                        )}
                      </button>
                    </>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
