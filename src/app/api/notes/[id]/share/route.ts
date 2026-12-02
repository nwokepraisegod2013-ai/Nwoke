import { NextResponse } from "next/server";
import { randomBytes } from "crypto";
import { getAppUser } from "@/lib/current-user";
import { prisma } from "@/lib/prisma";

export async function POST(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getAppUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  const note = await prisma.note.findFirst({ where: { id, ownerId: user.id, isDeleted: false } });
  if (!note) return NextResponse.json({ error: "Note not found" }, { status: 404 });
  const token = randomBytes(24).toString("hex");
  await prisma.noteShare.create({ data: { noteId: id, token, permission: "VIEW" } });
  await prisma.activity.create({ data: { userId: user.id, type: "NOTE_SHARED", metadata: { noteId: id } } });
  const base = process.env.NEXT_PUBLIC_APP_URL || new URL(_.url).origin;
  return NextResponse.json({ url: `${base}/share/${token}` });
}
