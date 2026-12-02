import { NextResponse } from "next/server";
import { getAppUser } from "@/lib/current-user";
import { prisma } from "@/lib/prisma";
import { noteInput } from "@/lib/validation";

type Context = { params: Promise<{ id: string }> };
export async function GET(_: Request, { params }: Context) {
  const user = await getAppUser(); if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  const note = await prisma.note.findFirst({ where: { id, ownerId: user.id, isDeleted: false } });
  return note ? NextResponse.json({ note }) : NextResponse.json({ error: "Not found" }, { status: 404 });
}
export async function PATCH(req: Request, { params }: Context) {
  const user = await getAppUser(); if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  const parsed = noteInput.safeParse(await req.json());
  if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  const existing = await prisma.note.findFirst({ where: { id, ownerId: user.id, isDeleted: false } });
  if (!existing) return NextResponse.json({ error: "Not found" }, { status: 404 });
  await prisma.noteVersion.create({ data: { noteId: id, content: existing.content, plainText: existing.plainText } });
  const note = await prisma.note.update({ where: { id }, data: { title: parsed.data.title || existing.title, content: parsed.data.content, plainText: parsed.data.plainText || "" } });
  await prisma.activity.create({ data: { userId: user.id, type: "NOTE_UPDATED", metadata: { noteId: id } } });
  return NextResponse.json({ note });
}
export async function DELETE(_: Request, { params }: Context) {
  const user = await getAppUser(); if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  const result = await prisma.note.updateMany({ where: { id, ownerId: user.id }, data: { isDeleted: true } });
  return result.count ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "Not found" }, { status: 404 });
}
