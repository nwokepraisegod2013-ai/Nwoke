"use client";

import Link from "next/link";
import { SignIn, SignUp } from "@clerk/nextjs";
import { useState } from "react";

type InvitationAcceptanceProps = {
  token: string;
  isAuthenticated: boolean;
};

type AcceptedWorkspace = {
  id: string;
  name: string;
};

export default function InvitationAcceptance({
  token,
  isAuthenticated,
}: InvitationAcceptanceProps) {
  const [authMode, setAuthMode] = useState<"sign-in" | "sign-up">("sign-in");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [workspace, setWorkspace] = useState<AcceptedWorkspace | null>(null);

  const returnUrl = `/business/invitations/accept?token=${encodeURIComponent(token)}`;

  async function acceptInvitation() {
    if (submitting) return;

    setSubmitting(true);
    setError("");

    try {
      const response = await fetch("/api/business/invitations/accept", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
        cache: "no-store",
      });

      const payload = await response.json().catch(() => null);

      if (!response.ok) {
        throw new Error(
          typeof payload?.error === "string"
            ? payload.error
            : "Unable to accept this invitation."
        );
      }

      if (!payload?.workspace?.id || !payload?.workspace?.name) {
        throw new Error("The invitation response was incomplete. Please refresh and check your workspace access.");
      }

      setWorkspace({
        id: payload.workspace.id,
        name: payload.workspace.name,
      });
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "Unable to accept this invitation."
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="auth-page">
      <section className="business-create-panel">
        {workspace ? (
          <>
            <h1>Workspace invitation accepted</h1>
            <p>
              You are now a member of <strong>{workspace.name}</strong>.
            </p>
            <Link className="button" href="/workspace/business">
              Open Business Hub
            </Link>
          </>
        ) : !isAuthenticated ? (
          <>
            <h1>Join a workspace</h1>
            <p>
              Sign in or create an account using the email address that
              received this invitation. That email must be verified before
              the invitation can be accepted.
            </p>

            <div className="business-header-actions">
              <button
                type="button"
                className="button"
                aria-pressed={authMode === "sign-in"}
                onClick={() => setAuthMode("sign-in")}
              >
                Sign in
              </button>
              <button
                type="button"
                className="button"
                aria-pressed={authMode === "sign-up"}
                onClick={() => setAuthMode("sign-up")}
              >
                Create account
              </button>
            </div>

            <div style={{ marginTop: 20 }}>
              {authMode === "sign-in" ? (
                <SignIn
                  forceRedirectUrl={returnUrl}
                  fallbackRedirectUrl={returnUrl}
                />
              ) : (
                <SignUp
                  forceRedirectUrl={returnUrl}
                  fallbackRedirectUrl={returnUrl}
                />
              )}
            </div>
          </>
        ) : (
          <>
            <h1>Accept workspace invitation</h1>
            <p>
              Confirm that you want to join the workspace associated with
              this invitation. Your verified email address must match the
              invited email address.
            </p>

            {error ? (
              <p className="business-alert business-alert-error" role="alert">
                {error}
              </p>
            ) : null}

            <button
              type="button"
              className="button"
              disabled={submitting}
              onClick={acceptInvitation}
            >
              {submitting ? "Accepting invitation..." : "Accept invitation"}
            </button>
          </>
        )}
      </section>
    </main>
  );
}