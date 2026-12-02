import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";

export default async function SharedNotePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const share = await prisma.noteShare.findFirst({ where: { token, revokedAt: null, OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }] }, include: { note: true } });
  if (!share) notFound();
  return <main className="shared-page"><div className="shared-brand">Nwoke</div><article><h1>{share.note.title}</h1><p className="muted">Shared document · View only</p><div className="shared-content">{share.note.plainText}</div></article></main>;
}
