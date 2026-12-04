import { auth } from "@clerk/nextjs/server";
import InvitationAcceptance from "./invitation-acceptance";

type InvitationPageProps = {
  searchParams: Promise<{ token?: string | string[] }>;
};

export default async function InvitationPage({
  searchParams,
}: InvitationPageProps) {
  const params = await searchParams;
  const token = typeof params.token === "string" ? params.token : "";

  if (!/^[a-f0-9]{64}$/i.test(token)) {
    return (
      <main className="auth-page">
        <section className="business-create-panel">
          <h1>Invalid invitation link</h1>
          <p>
            This workspace invitation link is invalid or incomplete. Ask the
            workspace administrator to send you a new invitation.
          </p>
        </section>
      </main>
    );
  }

  const { userId } = await auth();

  return (
    <InvitationAcceptance
      token={token}
      isAuthenticated={Boolean(userId)}
    />
  );
}