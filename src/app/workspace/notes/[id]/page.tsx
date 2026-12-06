import { notFound } from "next/navigation";
import { getAppUser } from "@/lib/current-user";
import { prisma } from "@/lib/prisma";
import NoteEditor from "@/components/editor/NoteEditor";

export default async function NotePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const user = await getAppUser();

  if (!user) return null;

  const note = await prisma.note.findFirst({
    where: {
      id,
      ownerId: user.id,
      isDeleted: false,
      projectLinks: { none: {} },
    },
  });

  if (!note) notFound();

  return (
    <NoteEditor
      initialNote={{
        id: note.id,
        title: note.title,
        content: note.content as Record<string, unknown>,
        plainText: note.plainText,
        updatedAt: note.updatedAt.toISOString(),
        isFavorite: note.isFavorite,
        isArchived: note.isArchived,
        folderId: note.folderId,
      }}
    />
  );
}
