"use client";

import { useEffect, useState } from "react";

type WorkspaceRole = "OWNER" | "ADMIN" | "MANAGER" | "MEMBER";

type Workspace = {
  id: string;
  name: string;
  role: WorkspaceRole;
  isOwner: boolean;
};

type Props = {
  value: string;
  onChange: (workspaceId: string) => void;
  onRoleChange?: (role: WorkspaceRole | null) => void;
};

export default function FinanceWorkspaceSelector({
  value,
  onChange,
  onRoleChange,
}: Props) {
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    async function loadWorkspaces() {
      try {
        const response = await fetch("/api/business", {
          cache: "no-store",
        });
        const result = await response.json();

        if (!response.ok) {
          throw new Error(result.error || "Unable to load business workspaces.");
        }

        if (!active) return;

        setWorkspaces(result.workspaces || []);
      } catch (err) {
        if (active) {
          setError(
            err instanceof Error
              ? err.message
              : "Unable to load business workspaces."
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    void loadWorkspaces();

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!value) {
      onRoleChange?.(null);
      return;
    }

    const selected = workspaces.find((workspace) => workspace.id === value);
    onRoleChange?.(selected?.role ?? null);
  }, [value, workspaces, onRoleChange]);

  function handleChange(workspaceId: string) {
    const selected = workspaces.find(
      (workspace) => workspace.id === workspaceId
    );

    onRoleChange?.(selected?.role ?? null);
    onChange(workspaceId);
  }

  return (
    <label className="finance-form-field finance-workspace-selector">
      <span>Finance scope</span>
      <select
        value={value}
        onChange={(event) => handleChange(event.target.value)}
        disabled={loading}
        aria-label="Select personal or business finance"
      >
        <option value="">Personal finance</option>
        {workspaces.map((workspace) => (
          <option key={workspace.id} value={workspace.id}>
            {workspace.name} ({workspace.role.toLowerCase()})
          </option>
        ))}
      </select>
      {loading && <small>Loading your business workspaces...</small>}
      {error && <small role="status">{error}</small>}
    </label>
  );
}