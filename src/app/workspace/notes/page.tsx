import Link from "next/link";
import { FileText, Plus, Search, Star } from "lucide-react";
import { getAppUser } from "@/lib/current-user";
import { prisma } from "@/lib/prisma";
import { formatDistanceToNow } from "date-fns";

type NotesPageProps = {
  searchParams: Promise<{ q?: string }>;
};

export default async function NotesPage({ searchParams }: NotesPageProps) {
  const user = await getAppUser();

  if (!user) {
    return null;
  }

  const params = await searchParams;
  const query = params.q?.trim().slice(0, 120) ?? "";

  const notes = await prisma.note.findMany({
    where: {
      ownerId: user.id,
      isDeleted: false,
      isArchived: false,
      projectLinks: { none: {} },
      ...(query
        ? {
            OR: [
              { title: { contains: query, mode: "insensitive" } },
              { plainText: { contains: query, mode: "insensitive" } },
            ],
          }
        : {}),
    },
    orderBy: { updatedAt: "desc" },
    take: 100,
    select: {
      id: true,
      title: true,
      plainText: true,
      isFavorite: true,
      updatedAt: true,
      folder: {
        select: { name: true },
      },
    },
  });

  return (
    <div className="page-wrap">
      <header className="page-header">
        <div>
          <div className="eyebrow">YOUR WORKSPACE</div>
          <h1>All notes</h1>
          <p>Everything you&apos;re thinking about, in one place.</p>
        </div>

        <Link className="button" href="/workspace/notes/new">
          <Plus size={17} /> New note
        </Link>
      </header>

      <form className="search-bar" method="GET" action="/workspace/notes">
        <Search size={17} />
        <input
          name="q"
          type="search"
          defaultValue={query}
          placeholder="Search titles and note content..."
          aria-label="Search notes"
        />
        {query ? (
          <Link href="/workspace/notes" aria-label="Clear search">
            Clear
          </Link>
        ) : null}
      </form>

      {notes.length ? (
        <div className="note-grid">
          {notes.map((note) => (
            <Link
              href={`/workspace/notes/${note.id}`}
              className="note-card"
              key={note.id}
            >
              <div className="note-card-top">
                <FileText size={17} />
                {note.isFavorite && <Star size={15} className="gold" />}
              </div>

              <h3>{note.title}</h3>

              <p>
                {note.plainText.slice(0, 135) ||
                  "Start writing your ideas..."}
              </p>

              {note.folder && (
                <small>Folder: {note.folder.name}</small>
              )}

              <small>
                Edited{" "}
                {formatDistanceToNow(note.updatedAt, {
                  addSuffix: true,
                })}
              </small>
            </Link>
          ))}
        </div>
      ) : (
        <div className="empty-state">
          <FileText size={32} />
          <h2>{query ? "No matching notes" : "Your ideas start here"}</h2>
          <p>
            {query
              ? "Try another search term or clear your search."
              : "Create your first note and let Nwoke help you develop it."}
          </p>
          {query ? (
            <Link className="button" href="/workspace/notes">
              Clear search
            </Link>
          ) : (
            <Link className="button" href="/workspace/notes/new">
              <Plus size={16} /> Create a note
            </Link>
          )}
        </div>
      )}
    </div>
  );
}
