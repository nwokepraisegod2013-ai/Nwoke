import { getAppUser } from "@/lib/current-user";
import { prisma } from "@/lib/prisma";
export default async function FoldersPage() {
 const user = await getAppUser(); if (!user) return null;
 const folders = await prisma.folder.findMany({ where: { ownerId: user.id }, include: { _count: { select: { notes: true } } } });
 return <div className="page-wrap"><div className="eyebrow">ORGANIZE</div><h1>Folders</h1><p className="muted">Your note collections.</p><div className="note-grid">{folders.map(f => <div className="note-card" key={f.id}><h3>{f.name}</h3><p>{f._count.notes} notes</p></div>)}</div>{!folders.length && <div className="empty-state">No folders yet. Folder creation endpoint is ready to extend.</div>}</div>;
}
