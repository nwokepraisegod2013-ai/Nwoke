import { notFound } from "next/navigation";
import { getAppUser } from "@/lib/current-user";
import { prisma } from "@/lib/prisma";
import { getBusinessWorkspaceAccess } from "@/lib/business-access";
import { buildProjectNoteAccess } from "@/lib/project-notes-access";
import NoteEditor from "@/components/editor/NoteEditor";

export default async function ProjectNotePage({
  params,
}: {
  params: Promise<{ id: string; noteId: string }>;
}) {
  const { id: projectId, noteId } = await params;
  const user = await getAppUser();

  if (!user) {
    notFound();
  }

  const project = await prisma.businessProject.findUnique({
    where: { id: projectId },
    select: {
      id: true,
      name: true,
      workspaceId: true,
    },
  });

  if (!project) {
    notFound();
  }

  const workspaceAccess = await getBusinessWorkspaceAccess(
    user.id,
    project.workspaceId
  );
  const access = buildProjectNoteAccess(workspaceAccess);

  if (!access?.canView) {
    notFound();
  }

  const projectNote = await prisma.businessProjectNote.findUnique({
    where: {
      projectId_noteId: {
        projectId,
        noteId,
      },
    },
    include: {
      note: true,
    },
  });

  if (!projectNote || projectNote.note.isDeleted) {
    notFound();
  }

  const note = projectNote.note;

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
      projectContext={{
        projectId: project.id,
        projectName: project.name,
        canManage: access.canManage,
      }}
    />
  );
}
