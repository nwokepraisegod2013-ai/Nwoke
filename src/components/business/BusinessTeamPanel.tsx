"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Copy, Loader2, MailPlus, RefreshCw, Shield, Trash2, Users, X
} from "lucide-react";

type Role = "ADMIN" | "MANAGER" | "MEMBER";

type TeamPerson = {
  id: string;
  name: string | null;
  email: string | null;
  imageUrl?: string | null;
};

type Member = {
  id: string;
  role: Role;
  createdAt: string;
  user: TeamPerson;
};

type Invitation = {
  id: string;
  email: string;
  role: Role;
  expiresAt: string;
  createdAt: string;
  invitedBy: { name: string | null; email: string | null };
};

type TeamData = {
  workspace: {
    id: string;
    name: string;
    owner: TeamPerson;
  };
  members: Member[];
  invitations: Invitation[];
};

type Props = {
  workspaceId: string;
  actorRole: "OWNER" | "ADMIN" | "MANAGER" | "MEMBER";
};

function roleLabel(role: string) {
  return role.charAt(0) + role.slice(1).toLowerCase();
}

function personLabel(person: TeamPerson) {
  return person.name?.trim() || person.email || "Workspace user";
}

function dateLabel(value: string) {
  return new Intl.DateTimeFormat("en", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(new Date(value));
}

export default function BusinessTeamPanel({ workspaceId, actorRole }: Props) {
  const canManage = actorRole === "OWNER" || actorRole === "ADMIN";
  const [data, setData] = useState<TeamData | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<Role>("MEMBER");
  const [invitationUrl, setInvitationUrl] = useState("");

  const request = useCallback(async (url: string, options?: RequestInit) => {
    const response = await fetch(url, {
      ...options,
      headers: {
        ...(options?.body ? { "Content-Type": "application/json" } : {}),
        ...options?.headers,
      },
    });

    const result = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(result.error || "The request could not be completed.");
    }
    return result;
  }, []);

  const load = useCallback(async () => {
    if (!canManage) return;
    setLoading(true);
    setError("");

    try {
      const result = await request(
        `/api/business/members?workspaceId=${encodeURIComponent(workspaceId)}`
      );
      setData(result as TeamData);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load workspace team.");
    } finally {
      setLoading(false);
    }
  }, [canManage, request, workspaceId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function inviteMember(event: React.FormEvent) {
    event.preventDefault();
    if (!email.trim()) return;

    setSaving(true);
    setError("");
    setNotice("");
    setInvitationUrl("");

    try {
      const result = await request("/api/business/members", {
        method: "POST",
        body: JSON.stringify({
          workspaceId,
          email: email.trim(),
          role,
        }),
      });

      setInvitationUrl(result.invitation.invitationUrl);
      setEmail("");
      setNotice("Invitation created. Copy the link and share it with the invited person.");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to create invitation.");
    } finally {
      setSaving(false);
    }
  }

  async function updateRole(memberId: string, nextRole: Role) {
    setError("");
    setNotice("");

    try {
      await request(`/api/business/members/${memberId}`, {
        method: "PATCH",
        body: JSON.stringify({ role: nextRole }),
      });
      setNotice("Team member role updated.");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to update role.");
      await load();
    }
  }

  async function removeMember(member: Member) {
    const name = personLabel(member.user);
    if (!window.confirm(`Remove ${name} from this workspace?`)) return;

    setError("");
    setNotice("");

    try {
      await request(`/api/business/members/${member.id}`, {
        method: "DELETE",
      });
      setNotice(`${name} was removed from the workspace.`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to remove member.");
    }
  }

  async function cancelInvitation(invitation: Invitation) {
    if (!window.confirm(`Cancel the invitation sent to ${invitation.email}?`)) return;

    setError("");
    setNotice("");

    try {
      await request(`/api/business/invitations/${invitation.id}`, {
        method: "DELETE",
      });
      setNotice("Invitation cancelled.");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to cancel invitation.");
    }
  }

  async function copyInvitation() {
    if (!invitationUrl) return;

    try {
      await navigator.clipboard.writeText(invitationUrl);
      setNotice("Invitation link copied to clipboard.");
    } catch {
      setError("Could not copy automatically. Select and copy the invitation link.");
    }
  }

  if (!canManage) return null;

  return (
    <section className="business-team-panel">
      <div className="business-team-heading">
        <div className="business-team-title">
          <span className="business-team-icon"><Users size={17} /></span>
          <div>
            <h4>Workspace team</h4>
            <p>Manage access, roles and invitations</p>
          </div>
        </div>
        <button
          type="button"
          className="business-icon-button"
          onClick={() => void load()}
          disabled={loading}
          aria-label="Refresh team"
          title="Refresh team"
        >
          <RefreshCw size={15} />
        </button>
      </div>

      {error && <div className="business-team-message is-error" role="alert">{error}</div>}
      {notice && <div className="business-team-message is-success" role="status">{notice}</div>}

      <form className="business-team-invite-form" onSubmit={inviteMember}>
        <label>
          Invite by email
          <input
            type="email"
            value={email}
            onChange={event => setEmail(event.target.value)}
            placeholder="colleague@example.com"
            maxLength={254}
            required
          />
        </label>
        <label>
          Workspace role
          <select value={role} onChange={event => setRole(event.target.value as Role)}>
            {actorRole === "OWNER" && <option value="ADMIN">Admin</option>}
            <option value="MANAGER">Manager</option>
            <option value="MEMBER">Member</option>
          </select>
        </label>
        <button className="button" type="submit" disabled={saving || !email.trim()}>
          {saving ? <Loader2 size={15} className="business-team-spinner" /> : <MailPlus size={15} />}
          {saving ? "Creating..." : "Create invitation"}
        </button>
      </form>

      {invitationUrl && (
        <div className="business-team-invitation-link">
          <label htmlFor={`invitation-link-${workspaceId}`}>Share this invitation link</label>
          <div>
            <input
              id={`invitation-link-${workspaceId}`}
              value={invitationUrl}
              readOnly
              onFocus={event => event.currentTarget.select()}
            />
            <button type="button" className="button button-secondary" onClick={() => void copyInvitation()}>
              <Copy size={14} /> Copy
            </button>
            <button
              type="button"
              className="business-icon-button"
              onClick={() => setInvitationUrl("")}
              aria-label="Close invitation link"
            >
              <X size={16} />
            </button>
          </div>
        </div>
      )}

      {loading ? (
        <div className="business-team-loading"><Loader2 size={17} className="business-team-spinner" /> Loading team...</div>
      ) : data ? (
        <>
          <div className="business-team-section">
            <div className="business-team-section-heading">
              <strong>People with access</strong>
              <span>{data.members.length + 1}</span>
            </div>

            <div className="business-team-person">
              <span className="business-team-avatar"><Shield size={16} /></span>
              <div className="business-team-person-info">
                <strong>{personLabel(data.workspace.owner)}</strong>
                <span>{data.workspace.owner.email || "Workspace owner"}</span>
              </div>
              <span className="business-team-role owner">Owner</span>
            </div>

            {data.members.map(member => {
              const isAdminActor = actorRole === "ADMIN";
              const canEditThisMember =
                member.role !== "ADMIN" || actorRole === "OWNER";

              return (
                <div className="business-team-person" key={member.id}>
                  <span className="business-team-avatar"><Users size={15} /></span>
                  <div className="business-team-person-info">
                    <strong>{personLabel(member.user)}</strong>
                    <span>{member.user.email || "No email address"}</span>
                  </div>

                  {canEditThisMember ? (
                    <select
                      className="business-team-role-select"
                      aria-label={`Role for ${personLabel(member.user)}`}
                      value={member.role}
                      disabled={isAdminActor && member.role === "ADMIN"}
                      onChange={event => void updateRole(member.id, event.target.value as Role)}
                    >
                      {actorRole === "OWNER" && <option value="ADMIN">Admin</option>}
                      <option value="MANAGER">Manager</option>
                      <option value="MEMBER">Member</option>
                    </select>
                  ) : (
                    <span className="business-team-role">{roleLabel(member.role)}</span>
                  )}

                  {canEditThisMember && (
                    <button
                      type="button"
                      className="business-icon-button business-delete-button"
                      onClick={() => void removeMember(member)}
                      aria-label={`Remove ${personLabel(member.user)}`}
                      title="Remove member"
                    >
                      <Trash2 size={15} />
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          <div className="business-team-section">
            <div className="business-team-section-heading">
              <strong>Pending invitations</strong>
              <span>{data.invitations.length}</span>
            </div>

            {data.invitations.length === 0 ? (
              <p className="business-team-empty">No pending invitations.</p>
            ) : (
              data.invitations.map(invitation => (
                <div className="business-team-person" key={invitation.id}>
                  <span className="business-team-avatar"><MailPlus size={15} /></span>
                  <div className="business-team-person-info">
                    <strong>{invitation.email}</strong>
                    <span>{roleLabel(invitation.role)} · Expires {dateLabel(invitation.expiresAt)}</span>
                  </div>
                  <span className="business-team-role pending">Pending</span>
                  <button
                    type="button"
                    className="business-icon-button business-delete-button"
                    onClick={() => void cancelInvitation(invitation)}
                    aria-label={`Cancel invitation for ${invitation.email}`}
                    title="Cancel invitation"
                  >
                    <X size={15} />
                  </button>
                </div>
              ))
            )}
          </div>
        </>
      ) : null}
    </section>
  );
}