import Link from "next/link";
import { FileText, Plus, Search, Star } from "lucide-react";
import { getAppUser } from "@/lib/current-user";
import { prisma } from "@/lib/prisma";
import { formatDistanceToNow } from "date-fns";

export default async function NotesPage() {
  const user = await getAppUser();
  if (!user) return null;
  const notes = await prisma.note.findMany({ where: { ownerId: user.id, isDeleted: false, isArchived: false }, orderBy: { updatedAt: "desc" } });
  return <div className="page-wrap">
    <header className="page-header"><div><div className="eyebrow">YOUR WORKSPACE</div><h1>All notes</h1><p>Everything you're thinking about, in one place.</p></div><Link className="button" href="/workspace/notes/new"><Plus size={17}/> New note</Link></header>
    <div className="search-bar"><Search size={17}/><input placeholder="Search your notes…" aria-label="Search notes"/></div>
    {notes.length ? <div className="note-grid">{notes.map(note => <Link href={`/workspace/notes/${note.id}`} className="note-card" key={note.id}><div className="note-card-top"><FileText size={17}/>{note.isFavorite && <Star size={15} className="gold"/>}</div><h3>{note.title}</h3><p>{note.plainText.slice(0, 135) || "Start writing your ideas…"}</p><small>Edited {formatDistanceToNow(note.updatedAt, { addSuffix: true })}</small></Link>)}</div> : <div className="empty-state"><FileText size={32}/><h2>Your ideas start here</h2><p>Create your first note and let Nwoke help you develop it.</p><Link className="button" href="/workspace/notes/new"><Plus size={16}/> Create a note</Link></div>}
  </div>;
}
