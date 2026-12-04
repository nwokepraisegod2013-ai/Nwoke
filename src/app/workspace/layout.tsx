import Link from "next/link";
import { UserButton } from "@clerk/nextjs";
import { BarChart3, BriefcaseBusiness, FileText, Folder, Plus, Search, Settings, Star, Trash2, WalletCards } from "lucide-react";
import { getAppUser } from "@/lib/current-user";
import { prisma } from "@/lib/prisma";

export default async function WorkspaceLayout({ children }: { children: React.ReactNode }) {
  const user = await getAppUser();
  if (!user) return null;
  const notes = await prisma.note.findMany({ where: { ownerId: user.id, isDeleted: false, isArchived: false }, orderBy: { updatedAt: "desc" }, take: 30, select: { id: true, title: true } });
  return (
    <div className="app-shell">
      <aside className="sidebar">
        <Link href="/" className="brand">Nwoke</Link>
        <Link href="/workspace/notes/new" className="new-note"><Plus size={16}/> New note</Link>
        <div className="side-label">WORKSPACE</div>
        <Link className="side-link active" href="/workspace/notes"><FileText size={16}/> All notes</Link>
        <Link className="side-link" href="/workspace/favorites"><Star size={16}/> Favorites</Link>
        <Link className="side-link" href="/workspace/folders"><Folder size={16}/> Folders</Link>
        <Link className="side-link" href="/workspace/trash"><Trash2 size={16}/> Trash</Link>
        <Link className="side-link" href="/workspace/analytics"><BarChart3 size={16}/> Analytics</Link>
        <Link className="side-link" href="/workspace/finance"><WalletCards size={16}/> Finance</Link>
        <div className="side-label business-label">BUSINESS</div>
        <Link className="side-link" href="/workspace/business"><BriefcaseBusiness size={16}/> Business hub</Link>
        <div className="notes-heading"><span>RECENT NOTES</span><Search size={14}/></div>
        <div className="recent-notes">{notes.map(n => <Link key={n.id} href={`/workspace/notes/${n.id}`}>{n.title || "Untitled note"}</Link>)}</div>
        <div className="sidebar-bottom"><Link className="side-link" href="/workspace/settings"><Settings size={16}/> Settings</Link><div className="profile"><UserButton /></div></div>
      </aside>
      <main className="workspace-main">{children}</main>
    </div>
  );
}
