import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import SharedNoteEditor from "@/components/editor/SharedNoteEditor";
import SharedNoteViewer from "@/components/editor/SharedNoteViewer";
import NoteComments from "@/components/editor/NoteComments";

export default async function SharedNotePage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;

  if (!/^[a-f0-9]{64}$/.test(token)) {
    notFound();
  }

  const share = await prisma.noteShare.findFirst({
    where: {
      token,
      revokedAt: null,
      OR: [
        { expiresAt: null },
        { expiresAt: { gt: new Date() } },
      ],
      note: {
        isDeleted: false,
        projectLinks: { none: {} },
      },
    },
    select: {
      permission: true,
      note: {
        select: {
          title: true,
          content: true,
          plainText: true,
        },
      },
    },
  });

  if (!share) {
    notFound();
  }

  return (
    <main className="shared-page">
      <header className="shared-page-header">
        <div className="shared-brand">Nwoke</div>
        <span className="shared-document-label">Shared document</span>
      </header>

      <div className="shared-page-intro">
        <h1>{share.note.title || "Untitled note"}</h1>
        <p>
          {share.permission === "EDIT"
            ? "You have permission to edit this document."
            : "You have view-only access to this document."}
        </p>
      </div>

      {share.permission === "EDIT" ? (
        <SharedNoteEditor
          token={token}
          initialNote={{
            title: share.note.title,
            content: share.note.content as Record<string, unknown>,
            plainText: share.note.plainText,
          }}
        />
      ) : (
        <article className="shared-document-card">
          <div className="shared-view-permission">VIEW ONLY</div>
          <div className="shared-content">
            <SharedNoteViewer
              content={share.note.content as Record<string, unknown>}
            />
          </div>
        </article>
      )}

      <NoteComments token={token} />

      <footer className="shared-page-footer">
        Shared securely with Nwoke
      </footer>
    </main>
  );
}
