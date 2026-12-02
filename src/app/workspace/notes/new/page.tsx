import { redirect } from "next/navigation";
import { getAppUser } from "@/lib/current-user";
import { prisma } from "@/lib/prisma";
export default async function NewNotePage() {
  const user = await getAppUser();
  if (!user) return null;
  const note = await prisma.note.create({ data: { ownerId: user.id, title: "Untitled note", content: { type: "doc", content: [{ type: "paragraph" }] }, plainText: "" } });
  await prisma.activity.create({ data: { userId: user.id, type: "NOTE_CREATED", metadata: { noteId: note.id } } });
  redirect(`/workspace/notes/${note.id}`);
}
