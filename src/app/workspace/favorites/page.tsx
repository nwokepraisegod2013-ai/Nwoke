import Link from "next/link";
import { getAppUser } from "@/lib/current-user";
import { prisma } from "@/lib/prisma";
export default async function FavoritesPage() {
 const user = await getAppUser(); if (!user) return null;
 const notes = await prisma.note.findMany({ where: { ownerId: user.id, isFavorite: true, isDeleted: false }, orderBy: { updatedAt: "desc" } });
 return <div className="page-wrap"><div className="eyebrow">YOUR COLLECTION</div><h1>Favorites</h1><p className="muted">Notes you have marked as important.</p><div className="note-grid">{notes.map(n => <Link className="note-card" href={`/workspace/notes/${n.id}`} key={n.id}><h3>{n.title}</h3><p>{n.plainText.slice(0,120)}</p></Link>)}</div></div>;
}
