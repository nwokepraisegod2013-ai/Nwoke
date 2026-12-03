import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { getAppUser } from "@/lib/current-user";
import { prisma } from "@/lib/prisma";
import { noteInput } from "@/lib/validation";

export async function GET() {
  const user = await getAppUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const notes = await prisma.note.findMany({ where: { ownerId: user.id, isDeleted: false }, orderBy: { updatedAt: "desc" } });
  return NextResponse.json({ notes });
}
export async function POST(req: Request) {
  const user = await getAppUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const parsed = noteInput.safeParse(await req.json());
  if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  const note = await prisma.note.create({ data: { ownerId: user.id, title: parsed.data.title || "Untitled note", content: parsed.data.content as Prisma.InputJsonValue, plainText: parsed.data.plainText || "" } });
  await prisma.activity.create({ data: { userId: user.id, type: "NOTE_CREATED", metadata: { noteId: note.id } } });
  return NextResponse.json({ note }, { status: 201 });
}
